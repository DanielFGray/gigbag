/**
 * The student's own pulse against the click: straight-line segments fitted to
 * the offsets of the notes played on a beat (docs/design/score-practice.md,
 * "Timing"). Each segment costs the absolute distances of its points from its
 * line, plus SEGMENT_COST_MS, so a change of pulse is believed only when it
 * saves more than that.
 *
 * One wrong note must stay wrong, so a segment's line is one that a single
 * point cannot move: a median. That sets how few points a segment may hold,
 * and nothing else does: a bar with two notes on its beats can change the
 * pulse as a bar with four can.
 */
/** An on-beat note: its written time and its offset from the click. */
export type BeatOffset = {
    readonly atMs: number;
    readonly offsetMs: number;
};
/**
 * The drift in ms at any written time, fitted to `points` in time order. A
 * segment's line holds until the next segment starts; before the first point
 * and after the last the drift holds their value. No points, no drift.
 *
 * `slipsMs` are the written times, in order, where the student lost their place
 * or stalled. A segment starts at its first point, or at the last slip since the
 * point before it: a student who rejoins off the beat is on the new pulse from there.
 */
export declare function fitDrift(points: ReadonlyArray<BeatOffset>, slipsMs: ReadonlyArray<number>): (atMs: number) => number;
