import { summarize } from "../click/timing.js";
import { barIndexOf } from "./score-rhythm.js";
/** The report's shape version, bumped when a field changes meaning or is removed. */
export const SCORE_TAKE_REPORT_VERSION = 1;
/** A rhythm figure must occur at least this many times to be listed: one chance occurrence is not a figure to work on. */
export const MIN_FIGURE_COUNT = 2;
/**
 * The report of an aligned take. `labels[i]` labels `take.onsets[i]` (the same
 * labels `rhythmLabels` gives the run), and `band` grades each note at its
 * gap. `extra` notes are counted in the bar of the nearest written onset.
 */
export function scoreTakeReport(take, labels, band, { envelope, pitch }) {
    if (labels.length !== take.onsets.length)
        throw new RangeError(`got ${labels.length} labels for ${take.onsets.length} onsets`);
    const entries = take.onsets.map((onset, i) => ({
        onset,
        label: labels[i],
        bar: barIndexOf(onset.written),
    }));
    const extraByBar = assignExtras(take, entries);
    const bars = [...Map.groupBy(entries, (entry) => entry.bar)].map(([bar, inBar]) => ({
        bar,
        ...summarizeOnsets(inBar.map((entry) => entry.onset), extraByBar.get(bar) ?? 0, band),
        driftMs: meanDrift(inBar.map((entry) => entry.onset)),
    }));
    bars.sort((a, b) => a.bar - b.bar);
    const figures = [...Map.groupBy(entries, (entry) => figureKey(entry.label))]
        .filter(([, inFigure]) => inFigure.length >= MIN_FIGURE_COUNT)
        .map(([, inFigure]) => ({
        figure: plainLabel(inFigure[0].label),
        ...summarizeOnsets(inFigure.map((entry) => entry.onset), 0, band),
    }));
    figures.sort(worstFirst);
    return {
        version: SCORE_TAKE_REPORT_VERSION,
        pitch: pitch ?? "timing only",
        whole: summarizeOnsets(take.onsets, take.extra.length, band),
        bars,
        figures,
        notes: playedNoteTimes(take),
        envelope,
    };
}
/** The summary of a group of onsets, with the extra notes counted for it. */
function summarizeOnsets(onsets, extra, band) {
    const played = onsets.filter((onset) => onset.status === "played");
    const summary = summarize(played.map((onset) => ({ offsetMs: onset.placementMs, gapMs: onset.gapMs })), band);
    let missed = 0;
    let notHeard = 0;
    for (const onset of onsets) {
        if (onset.status === "missed")
            missed++;
        else if (onset.status === "not heard")
            notHeard++;
    }
    return {
        count: summary.count,
        meanMs: summary.meanMs,
        spreadMs: summary.spreadMs,
        bands: { tight: summary.tight, ok: summary.ok },
        missed,
        extra,
        notHeard,
    };
}
/** The mean drift of a group's played notes, or 0 if it has none. */
function meanDrift(onsets) {
    const played = onsets.filter((onset) => onset.status === "played");
    return played.length === 0 ? 0 : played.reduce((sum, onset) => sum + onset.driftMs, 0) / played.length;
}
/** Each extra note belongs to the bar of the written onset nearest it in time. */
function assignExtras(take, entries) {
    const counts = new Map();
    if (entries.length === 0)
        return counts;
    for (const atMs of take.extra) {
        let nearest = entries[0];
        let distance = Math.abs(nearest.onset.written.atMs - atMs);
        for (const entry of entries.slice(1)) {
            const next = Math.abs(entry.onset.written.atMs - atMs);
            if (next < distance) {
                nearest = entry;
                distance = next;
            }
        }
        counts.set(nearest.bar, (counts.get(nearest.bar) ?? 0) + 1);
    }
    return counts;
}
/** Every played note's time once, including notes shared by a group of onsets and extra notes, in time order. */
function playedNoteTimes(take) {
    const times = new Set();
    for (const onset of take.onsets)
        if (onset.playedMs !== null)
            times.add(onset.playedMs);
    for (const atMs of take.extra)
        times.add(atMs);
    return [...times].sort((a, b) => a - b);
}
/** A canonical key for a rhythm figure: its place, tags and cell. */
const figureKey = ({ place, tags, cell }) => JSON.stringify([place, [...tags].sort(), cell]);
/** A label as plain data, with no reference into the score or the caller's array. */
const plainLabel = ({ place, tags, cell }) => ({ place, tags: [...tags], cell });
/** Worst first: fewest notes in the tight band, then fewest in ok, then largest error, then spread, then label. */
function worstFirst(a, b) {
    return (a.bands.tight - b.bands.tight ||
        a.bands.ok - b.bands.ok ||
        Math.abs(b.meanMs) - Math.abs(a.meanMs) ||
        b.spreadMs - a.spreadMs ||
        compare(figureKey(a.figure), figureKey(b.figure)));
}
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
