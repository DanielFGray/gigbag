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
export function scoreTakeReport(take, labels, band, { envelope, run, pitch }) {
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
        run: structuredClone(run),
        onsets: entries.map(({ onset, bar }) => ({
            bar,
            atMs: onset.written.atMs,
            status: onset.status,
            playedMs: onset.playedMs,
            driftMs: onset.driftMs,
            placementMs: onset.placementMs,
            grade: gradeOf(onset, band),
        })),
        pitch: pitch ?? "timing only",
        whole: summarizeOnsets(take.onsets, take.extra.length, band),
        bars,
        figures,
        notes: playedNoteTimes(take),
        envelope,
    };
}
/** The window a played note fell in, as `summarize` counts it. */
function gradeOf({ placementMs, gapMs }, band) {
    if (placementMs === null)
        return null;
    const { tightMs, okMs } = band(gapMs);
    const error = Math.abs(placementMs);
    return error <= tightMs ? "tight" : error <= okMs ? "ok" : "off";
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
/**
 * The written onset nearest `atMs`, the earlier of two as near. An extra note
 * has no written bar of its own: it counts, and is drawn, in this onset's.
 */
export function nearestOnset(onsets, atMs) {
    let nearest;
    for (const onset of onsets)
        if (nearest === undefined || Math.abs(onset.atMs - atMs) < Math.abs(nearest.atMs - atMs))
            nearest = onset;
    return nearest;
}
/** How many extra notes each bar counts, by master bar index. */
function assignExtras(take, entries) {
    const onsets = entries.map(({ onset, bar }) => ({ atMs: onset.written.atMs, bar }));
    const counts = new Map();
    for (const atMs of take.extra) {
        const bar = nearestOnset(onsets, atMs)?.bar;
        if (bar !== undefined)
            counts.set(bar, (counts.get(bar) ?? 0) + 1);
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
/**
 * The share of a figure's timing evidence in each band: a missed onset is
 * evidence and lies in neither band, while a not-heard legato onset is no
 * evidence either way. Undefined when the figure has no timing evidence.
 */
const evidenceShares = (report) => {
    const evidence = report.count + report.missed;
    return evidence === 0
        ? undefined
        : {
            ok: (report.count * report.bands.ok) / evidence,
            tight: (report.count * report.bands.tight) / evidence,
        };
};
/**
 * Worst first: no timing evidence ranks after every figure that has it, then
 * the smaller share in the ok band is worse, then the smaller share in the
 * tight band. Ties keep the order the figures first occur.
 */
function worstFirst(a, b) {
    const x = evidenceShares(a);
    const y = evidenceShares(b);
    if (x === undefined || y === undefined)
        return x === undefined ? (y === undefined ? 0 : 1) : -1;
    return x.ok - y.ok || x.tight - y.tight;
}
