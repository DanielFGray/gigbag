import { Listener } from "./listener.js";
import { clickBias, median } from "./timing.js";
const largestCluster = (candidates, tolerance) => {
    let best = [];
    let bestSpread = Number.POSITIVE_INFINITY;
    for (const center of candidates) {
        // At most one candidate per beat may join a cluster (the closest to the center).
        const byBeat = new Map();
        for (const candidate of candidates) {
            if (Math.abs(candidate.latency - center.latency) > tolerance)
                continue;
            const existing = byBeat.get(candidate.beat);
            if (existing === undefined ||
                Math.abs(candidate.latency - center.latency) < Math.abs(existing.latency - center.latency)) {
                byBeat.set(candidate.beat, candidate);
            }
        }
        const cluster = [...byBeat.values()];
        if (cluster.length < best.length)
            continue;
        let min = Number.POSITIVE_INFINITY;
        let max = Number.NEGATIVE_INFINITY;
        for (const candidate of cluster) {
            if (candidate.latency < min)
                min = candidate.latency;
            if (candidate.latency > max)
                max = candidate.latency;
        }
        const spread = max - min;
        if (cluster.length > best.length || spread < bestSpread) {
            best = cluster;
            bestSpread = spread;
        }
    }
    return best;
};
export class Session {
    plan;
    listener;
    bias;
    candidates = [];
    centers = [];
    nextClick = 0;
    /** The frame from which notes count, once the count-in is over. */
    earliest;
    waiting = [];
    /** Heard count-in clicks whose leak the listener cannot measure yet. */
    unmeasuredLeaks = [];
    clickLeaks = [];
    constructor(plan) {
        this.plan = plan;
        this.listener = new Listener(plan.sampleRate);
        this.bias = clickBias(plan.sampleRate);
    }
    /** The context frame at which count-in click `beat` is scheduled, the first being 0. */
    static clickFrame(plan, beat) {
        return plan.firstClick + Math.round(beat * plan.framesPerBeat);
    }
    hear(samples, start) {
        const events = [];
        // A busy audio thread can skip blocks. The listener cannot analyse across
        // the gap, so a new one starts after it; the latency stays.
        const expected = this.listener.expects;
        if (!Number.isNaN(expected) && start !== expected) {
            events.push({ _tag: "Dropout", frames: start - expected });
            this.listener = new Listener(this.plan.sampleRate);
            this.listener.clickLeak = this.clickLeak();
            this.unmeasuredLeaks.length = 0;
        }
        // A note the listener could not place goes untimed.
        for (const note of this.listener.push(samples, start))
            if (note.frame !== undefined)
                this.waiting.push(note.frame);
        this.measureLeaks();
        while (this.earliest === undefined) {
            const measured = this.measureNextClick();
            if (measured === "pending")
                break;
            for (const candidate of measured) {
                this.candidates.push(candidate);
                this.unmeasuredLeaks.push(candidate);
                if (!this.centers.some((center) => Math.abs(candidate.latency - center) <= this.searchRadius())) {
                    this.centers.push(candidate.latency);
                }
            }
            this.nextClick++;
            if (this.nextClick === this.plan.countInBeats)
                events.push(this.endCountIn());
        }
        if (this.earliest === undefined)
            return events;
        const { sampleRate, startFrame } = this.plan;
        for (const onset of this.waiting.splice(0))
            if (onset >= this.earliest)
                events.push({ _tag: "Note", atMs: ((onset - startFrame) / sampleRate) * 1000 });
        return events;
    }
    endCountIn() {
        const { sampleRate, countInBeats, startFrame } = this.plan;
        // Halfway from the count-in's last click to the run's start: half a beat on
        // a steady click, less before a pick-up that starts off the beat.
        const lastClick = Session.clickFrame(this.plan, countInBeats - 1);
        const heardFirstBeat = (latency) => (lastClick + startFrame) / 2 + latency;
        const cluster = largestCluster(this.candidates, this.searchRadius());
        if (cluster.length < countInBeats / 2) {
            // What the count-in took for clicks were other sounds, such as notes
            // played over headphones; their levels would hide every later note.
            this.unmeasuredLeaks.length = 0;
            this.clickLeaks.length = 0;
            this.listener.clickLeak = 0;
            this.earliest = heardFirstBeat(0);
            return { _tag: "MissedClick" };
        }
        const members = new Set(cluster);
        for (let i = this.unmeasuredLeaks.length - 1; i >= 0; i--) {
            if (!members.has(this.unmeasuredLeaks[i]))
                this.unmeasuredLeaks.splice(i, 1);
        }
        this.clickLeaks.length = 0;
        for (const candidate of cluster)
            if (candidate.leak !== undefined)
                this.clickLeaks.push(candidate.leak);
        this.listener.clickLeak = this.clickLeak();
        const latency = median(cluster.map((candidate) => candidate.latency));
        this.earliest = heardFirstBeat(latency);
        return { _tag: "MeasuredLatency", latencyMs: (latency / sampleRate) * 1000, clickLeak: this.clickLeak() };
    }
    /**
     * Candidate latencies and arrivals for the next count-in click, once the mic
     * has had time to hear it. Searches the full window so a stray beat-0
     * transient cannot blind calibration, and also searches narrowly around each
     * previously seen latency center so a loud transient later in the beat does
     * not mask a real click.
     */
    measureNextClick() {
        const { sampleRate, framesPerBeat } = this.plan;
        const beat = this.nextClick;
        const scheduled = Session.clickFrame(this.plan, beat);
        const radius = this.searchRadius();
        const to = scheduled + Math.min(framesPerBeat, MAX_LATENCY_SECONDS * sampleRate);
        if (this.listener.analysedUpTo < to)
            return "pending";
        const found = [];
        const fullArrival = this.listener.clickArrival(scheduled, to);
        if (fullArrival !== undefined)
            found.push({ beat, latency: fullArrival - this.bias - scheduled, arrival: fullArrival });
        for (const center of this.centers) {
            if (found.some((candidate) => Math.abs(candidate.latency - center) <= radius))
                continue;
            const from = scheduled + center + this.bias - radius;
            const end = scheduled + center + this.bias + radius;
            if (this.listener.analysedUpTo < end)
                continue;
            const arrival = this.listener.clickArrival(from, end);
            if (arrival !== undefined)
                found.push({ beat, latency: arrival - this.bias - scheduled, arrival });
        }
        return found;
    }
    searchRadius() {
        return CLICK_SEARCH_SECONDS * this.plan.sampleRate;
    }
    /**
     * Measures the leak of each heard count-in click once the listener has
     * analysed past it. The median keeps a stray note in the count-in from
     * raising the note threshold.
     */
    measureLeaks() {
        let changed = false;
        while (this.unmeasuredLeaks.length > 0) {
            const candidate = this.unmeasuredLeaks[0];
            const leak = this.listener.leakAt(candidate.arrival);
            if (leak === undefined)
                break;
            this.unmeasuredLeaks.shift();
            candidate.leak = leak;
            if (this.earliest !== undefined)
                this.clickLeaks.push(leak);
            changed = true;
        }
        if (!changed)
            return;
        if (this.earliest === undefined) {
            const cluster = largestCluster(this.candidates, this.searchRadius());
            this.clickLeaks.length = 0;
            for (const candidate of cluster)
                if (candidate.leak !== undefined)
                    this.clickLeaks.push(candidate.leak);
        }
        this.listener.clickLeak = this.clickLeak();
    }
    clickLeak() {
        return this.clickLeaks.length === 0 ? 0 : median(this.clickLeaks);
    }
}
const MAX_LATENCY_SECONDS = 0.5;
const CLICK_SEARCH_SECONDS = 0.015;
