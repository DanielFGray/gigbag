/**
 * The student's own pulse against the click: straight-line segments fitted to
 * the offsets of the notes played on a beat (docs/design/score-practice.md,
 * "Timing"). Each segment costs the absolute distances of its points from its
 * line, plus SEGMENT_COST_MS, so a change of pulse is believed only when it
 * saves more than that. Absolute distances, unlike squares, let one wrong note
 * stay wrong instead of bending the line towards it.
 */
/** An on-beat note: its written time and its offset from the click. */
export type BeatOffset = {
    readonly atMs: number;
    readonly offsetMs: number;
};
/**
 * The drift in ms at any written time, fitted to `points` in time order. A
 * segment's line holds until the next segment's first point; before the first
 * point and after the last the drift holds their value. No points, no drift.
 */
export declare function fitDrift(points: ReadonlyArray<BeatOffset>): (atMs: number) => number;
