import type { ScoreOnset } from "./score-onsets.ts";
export type AlignedOnset = {
    readonly written: ScoreOnset;
    /** "not heard" is a legato onset with no note: it may have been played without an attack. */
    readonly status: "played" | "missed" | "not heard";
    /** The note played for this onset's group, or null. */
    readonly playedMs: number | null;
    /** The note's time minus the written time it is timed from: negative is early. Null when unplayed. */
    readonly offsetMs: number | null;
    /** The student's own pulse against the click here. */
    readonly driftMs: number;
    /** Offset minus drift: what the note is graded by. Null when unplayed. */
    readonly placementMs: number | null;
    /** From the written time it is timed from to the next group's first onset; unlimited after the last. */
    readonly gapMs: number;
};
export type Alignment = {
    /** One for each written onset, in the order given. */
    readonly onsets: ReadonlyArray<AlignedOnset>;
    /** The notes that were played for no onset. */
    readonly extra: ReadonlyArray<number>;
};
/**
 * `playedMs` are the take's notes in time order, on the click's clock after
 * latency, counted like `ScoreOnset.atMs`. `written` is in play order.
 */
export declare function alignTake(playedMs: ReadonlyArray<number>, written: ReadonlyArray<ScoreOnset>): Alignment;
