import { scoreRunBars } from "./score-onsets.js";
import { nearestOnset } from "./score-report.js";
/** The bars of `report`'s run in play order; a repeat lists its bar once for each pass. */
export function takeBars(score, report) {
    const bars = scoreRunBars(score, report.run).map((bar) => ({
        ...bar,
        onsets: [],
        extras: [],
    }));
    const distance = ({ startMs, endMs }, atMs) => Math.max(startMs - atMs, atMs - endMs, 0);
    // What is on a bar line belongs to the bar it opens, so the later bar is asked first.
    const later = bars.toReversed();
    const placed = new Map();
    // A grace note sounds before its bar, so an onset goes by its written bar, then by time among that bar's passes.
    for (const onset of report.onsets) {
        const passes = later.filter((bar) => bar.bar === onset.bar);
        const home = passes.reduce((best, bar) => (best === undefined || distance(bar, onset.atMs) < distance(best, onset.atMs) ? bar : best), undefined);
        if (home === undefined)
            continue;
        home.onsets.push(onset);
        placed.set(onset, home);
    }
    const paired = new Set(report.onsets.map((onset) => onset.playedMs));
    for (const atMs of report.notes) {
        if (paired.has(atMs))
            continue;
        const onset = nearestOnset(report.onsets, atMs);
        if (onset !== undefined)
            placed.get(onset)?.extras.push(atMs);
    }
    return bars;
}
/** A pulse this far off the click is worth saying: the ok window of a note with time to be precise. */
export const DRIFT_WORTH_MS = 20;
/** "your pulse dragged ~38 ms", or undefined for a pulse close to the click. */
export const pulseWords = (driftMs) => Math.abs(driftMs) < DRIFT_WORTH_MS
    ? undefined
    : `pulse ${driftMs > 0 ? "dragged" : "rushed"} ~${Math.round(Math.abs(driftMs))} ms`;
/** The written bars with the most to fix, worst first: at most `limit`, and none that went well. */
export function workOn(report, limit = 3) {
    return report.bars
        .map((bar) => {
        const off = report.onsets.filter((onset) => onset.bar === bar.bar && onset.grade === "off");
        const early = off.filter((onset) => (onset.placementMs ?? 0) < 0).length;
        const late = off.length - early;
        const pulse = pulseWords(bar.driftMs);
        return {
            bar: bar.bar,
            drift: Math.abs(bar.driftMs),
            trouble: bar.missed + bar.extra + off.length + (pulse === undefined ? 0 : 1),
            why: [
                bar.missed > 0 ? `${bar.missed} missed` : undefined,
                early > 0 ? `${early} early` : undefined,
                late > 0 ? `${late} late` : undefined,
                bar.extra > 0 ? `${bar.extra} extra` : undefined,
                pulse,
            ]
                .filter((part) => part !== undefined)
                .join(", "),
        };
    })
        .filter(({ trouble }) => trouble > 0)
        .sort((a, b) => b.trouble - a.trouble || b.drift - a.drift || a.bar - b.bar)
        .slice(0, limit)
        .map(({ bar, why }) => ({ bar, why }));
}
