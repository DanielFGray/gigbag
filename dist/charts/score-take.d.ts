/**
 * Grades a take heard over a score (docs/design/score-practice.md): the one
 * chain from the note times the click engine heard to the report a view draws
 * and an app saves.
 */
import type { model } from "@coderline/alphatab";
import type { Envelope } from "../click/envelope.ts";
import type { PitchNote } from "./pitch-notes.ts";
import { type ScoreOnsetOptions } from "./score-onsets.ts";
import { type ScoreTakeReport } from "./score-report.ts";
/** What the click engine heard: `Take`'s fields, once the count-in has measured the latency. */
export interface HeardTake {
    /** Each note's `atMs`, the latency still in it. */
    readonly notesMs: ReadonlyArray<number>;
    readonly latencyMs: number;
    readonly envelope: Envelope;
}
/**
 * The report of `take` played over `run` of `score`. With `pitches`, the take's
 * transcribed notes on the click's clock after latency (`transcribeTake`),
 * pitch helps the alignment and each onset gets a pitch grade; without them the
 * report is timing only. A drum track is graded for timing only either way.
 */
export declare function gradeTake(score: model.Score, run: ScoreOnsetOptions, take: HeardTake, pitches?: ReadonlyArray<PitchNote>): ScoreTakeReport<Envelope>;
