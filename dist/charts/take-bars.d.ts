/**
 * A score take report laid out for reading: the run's bars as they were played,
 * each with its onsets and extra notes, and the bars most worth working on.
 */
import type { model } from "@coderline/alphatab";
import { type RunBar } from "./score-onsets.ts";
import { type OnsetReport, type ScoreTakeReport } from "./score-report.ts";
export type TakeBar = RunBar & {
    readonly onsets: ReadonlyArray<OnsetReport>;
    /** Notes played for no written onset, at these times: those whose nearest written onset is this bar's. */
    readonly extras: ReadonlyArray<number>;
};
/** The bars of `report`'s run in play order; a repeat lists its bar once for each pass. */
export declare function takeBars(score: model.Score, report: ScoreTakeReport): ReadonlyArray<TakeBar>;
/** A pulse this far off the click is worth saying: the ok window of a note with time to be precise. */
export declare const DRIFT_WORTH_MS = 20;
/** "your pulse dragged ~38 ms", or undefined for a pulse close to the click. */
export declare const pulseWords: (driftMs: number) => string | undefined;
export interface WorkOn {
    /** The master bar, counted from 0. */
    readonly bar: number;
    /** What went wrong there, in words. */
    readonly why: string;
}
/** The written bars with the most to fix, worst first: at most `limit`, and none that went well. */
export declare function workOn(report: ScoreTakeReport, limit?: number): ReadonlyArray<WorkOn>;
