import { useSyncExternalStore } from "react";
import { PitchTracker } from "./pitch.js";
/** The readings kept: 30 s of unbroken sound. Older ones are dropped, so a long session costs no more than a short one. */
export const KEPT_READINGS = 3000;
/** A pitch counts as sounding this long after its last reading, so that a string dying away does not flicker. */
const HOLD_MS = 250;
const NO_READINGS = [];
/** The readings so far. The component that calls this renders again as readings come. */
export function usePitchReadings(pitch) {
    return useSyncExternalStore(pitch.subscribe, pitch.getReadings, () => NO_READINGS);
}
/** The pitch sounding now, or null. The component that calls this renders again as it changes. */
export function useSoundingPitch(pitch) {
    return useSyncExternalStore(pitch.subscribe, pitch.getSounding, () => null);
}
/** Tracks the pitch of one run of `clickTrack` with `listen`. An app that runs it without the hook feeds one itself. */
export class PitchFeed {
    run = null;
    readings = NO_READINGS;
    sounding = null;
    listeners = new Set();
    subscribe = (listener) => {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    };
    getReadings = () => this.readings;
    getSounding = () => this.sounding;
    hear(event) {
        if (event._tag === "Started")
            this.run = { plan: event.plan, tracker: new PitchTracker(event.plan.sampleRate) };
        if (event._tag === "Captured")
            this.track(event.samples, event.start);
        if (event._tag === "Failed")
            this.end();
    }
    /** The run has stopped: nothing sounds any more. */
    end() {
        this.run = null;
        this.set(this.readings, null);
    }
    track(samples, start) {
        if (this.run === null)
            return;
        if (this.listeners.size === 0) {
            this.sounding = null;
            return;
        }
        const { plan, tracker } = this.run;
        const msAt = (frame) => ((frame - plan.startFrame) / plan.sampleRate) * 1000;
        const heard = tracker.push(samples, start).map(({ frame, midi }) => ({ atMs: msAt(frame), midi }));
        const newest = heard.at(-1) ?? this.sounding;
        const sounding = newest !== null && msAt(start + samples.length) - newest.atMs <= HOLD_MS ? newest : null;
        if (heard.length > 0)
            this.set([...this.readings, ...heard].slice(-KEPT_READINGS), sounding);
        else if (sounding !== this.sounding)
            this.set(this.readings, sounding);
    }
    set(readings, sounding) {
        this.readings = readings;
        this.sounding = sounding;
        for (const listener of this.listeners)
            listener();
    }
}
