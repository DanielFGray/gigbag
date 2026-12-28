/**
 * The score take report (docs/design/score-practice.md, "Report"): plain,
 * JSON-serializable data an app saves, covering the whole piece, each bar and
 * each rhythm figure, with every played note's time and the take's loudness
 * envelope. The kit stores nothing.
 */
import type { Band } from "../click/timing.ts";
import type { Alignment, AlignedOnset } from "./score-align.ts";
import type { ScoreOnsetOptions } from "./score-onsets.ts";
import type { OnsetPitch } from "./score-pitch.ts";
import { type RhythmLabel } from "./score-rhythm.ts";
/** The report's shape version, bumped when a field changes meaning or is removed. */
export declare const SCORE_TAKE_REPORT_VERSION = 1;
/** A rhythm figure must occur at least this many times to be listed: one chance occurrence is not a figure to work on. */
export declare const MIN_FIGURE_COUNT = 2;
/** `gradePitch`'s results, one per aligned onset (null where there is no grade); absent, the report reads "timing only". */
export type PitchResults = ReadonlyArray<OnsetPitch | null>;
/** What the report records for a whole piece, one bar or one rhythm figure. */
export interface ScoreSummary {
    /** Played written onsets: notes the alignment paired with the score. */
    readonly count: number;
    /** Mean placement (offset minus drift) in ms: negative rushes, positive drags. */
    readonly meanMs: number;
    /** Standard deviation of placement in ms. */
    readonly spreadMs: number;
    /** Share of played notes inside each tolerance window (ok includes tight), from 0 to 1. */
    readonly bands: {
        readonly tight: number;
        readonly ok: number;
    };
    /** Written onsets left unplayed that may start with an attack. */
    readonly missed: number;
    /** Played notes paired with no written onset. */
    readonly extra: number;
    /** Written legato onsets left unplayed: "not heard", never missed. */
    readonly notHeard: number;
}
/** One bar of the report: its summary and the student's pulse there. */
export interface BarReport extends ScoreSummary {
    /** The master bar's 0-based index. */
    readonly bar: number;
    /** Mean drift of the bar's played notes: the student's pulse against the click, in ms. */
    readonly driftMs: number;
}
/** One rhythm figure of the report, with the label that names it. */
export interface FigureReport extends ScoreSummary {
    readonly figure: RhythmLabel;
}
/** The window a played note fell in: "ok" is outside tight and inside ok; "off" is outside both. */
export type Grade = "tight" | "ok" | "off";
/** One written onset of the run, as it was played. Times are ms on the report's clock. */
export interface OnsetReport {
    /** The master bar of the written notes, counted from 0. */
    readonly bar: number;
    /** When the score writes it. */
    readonly atMs: number;
    readonly status: AlignedOnset["status"];
    /** The note played for it, or null. */
    readonly playedMs: number | null;
    /** The student's own pulse against the click here. */
    readonly driftMs: number;
    /** Offset minus drift, what the note is graded by; null when unplayed. */
    readonly placementMs: number | null;
    /** Null when unplayed. */
    readonly grade: Grade | null;
}
/** The score take report: plain JSON data, versioned, with nothing stored by the kit. */
export interface ScoreTakeReport<Envelope = unknown> {
    readonly version: typeof SCORE_TAKE_REPORT_VERSION;
    /** What was played: `scoreOnsets(score, run)` lists the written onsets `onsets` reports, in the same order. */
    readonly run: ScoreOnsetOptions;
    readonly onsets: ReadonlyArray<OnsetReport>;
    /** Pitch results, one for each of `onsets`, or "timing only" when the take has none (as before pitch existed). */
    readonly pitch: "timing only" | PitchResults;
    readonly whole: ScoreSummary;
    /** One entry per master bar that has written onsets, by bar index. */
    readonly bars: ReadonlyArray<BarReport>;
    /** Rhythm figures with at least MIN_FIGURE_COUNT onsets, worst first. */
    readonly figures: ReadonlyArray<FigureReport>;
    /** Every played note's time in ms on the report's clock, once each, in time order. */
    readonly notes: ReadonlyArray<number>;
    /** The take's loudness envelope, kept as the envelope's owner gave it: plain JSON, about 100 values a second. */
    readonly envelope: Envelope;
}
/** The extra facts a report carries besides the alignment, labels and tolerance. */
export interface ScoreTakeReportDetails<Envelope = unknown> {
    readonly envelope: Envelope;
    readonly run: ScoreOnsetOptions;
    /** Pitch results for the take; omitted (or undefined) leaves the report "timing only". */
    readonly pitch?: PitchResults;
}
/**
 * The report of an aligned take. `labels[i]` labels `take.onsets[i]` (the same
 * labels `rhythmLabels` gives the run), and `band` grades each note at its
 * gap. `extra` notes are counted in the bar of the nearest written onset.
 */
export declare function scoreTakeReport<Envelope>(take: Alignment, labels: ReadonlyArray<RhythmLabel>, band: Band, { envelope, run, pitch }: ScoreTakeReportDetails<Envelope>): ScoreTakeReport<Envelope>;
/**
 * The written onset nearest `atMs`, the earlier of two as near. An extra note
 * has no written bar of its own: it counts, and is drawn, in this onset's.
 */
export declare function nearestOnset<T extends {
    readonly atMs: number;
}>(onsets: ReadonlyArray<T>, atMs: number): T | undefined;
