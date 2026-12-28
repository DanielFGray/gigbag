/**
 * Marks a take's result on the score (docs/design/score-practice.md,
 * "Display"): each written note takes the colour of how it was played, and a
 * missed one an X note head. Colour is the secondary cue, so a missed note also
 * gets a ✕ above its beat, which shows on a tab staff, where there are no note
 * heads.
 */
import { model } from "@coderline/alphatab";
import type { ScoreTakeReport } from "./score-report.ts";
/** The secondary colour of each result on the score. */
export declare const MARK_COLOURS: {
    readonly tight: "#15803d";
    readonly ok: "#b45309";
    readonly off: "#dc2626";
    readonly missed: "#6b7280";
};
export declare const MISSED_TEXT = "\u2715";
/**
 * Changes how the notes of `report`'s run look in `score`, and returns the
 * function that puts them back. Draw the score again after either (the
 * player's `redraw`).
 */
export declare function markTake(score: model.Score, report: ScoreTakeReport): () => void;
