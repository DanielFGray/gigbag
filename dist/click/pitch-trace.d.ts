import { type Parts } from "../player/parts.ts";
import type { PitchPoint } from "./pitch.ts";
/** A written note to play against: an onset, how long it lasts, and its MIDI pitches. */
export type ExpectedNote = {
    /** Milliseconds after the run's first beat, like `ScoreOnset.atMs`. */
    readonly atMs: number;
    /** How long the note sounds; defaults to 100 ms when omitted. */
    readonly durationMs?: number;
    /** MIDI pitches that start here; a chord draws one bar per pitch. */
    readonly pitches: ReadonlyArray<number>;
};
export type PitchTraceProps = {
    /** The written notes, such as `scoreOnsets` of the run. */
    readonly expected: ReadonlyArray<ExpectedNote>;
    /** Live readings, such as `Take.pitch`. */
    readonly readings: ReadonlyArray<Pick<PitchPoint, "atMs" | "midi">>;
    /** Measured speaker-to-mic latency to take off each reading; defaults to 0. */
    readonly latencyMs?: number;
    /** Drawing height in CSS pixels; it fills its container's width. */
    readonly height?: number;
    /** Left edge of the time range, in ms after the run's first beat. */
    readonly fromMs?: number;
    /** Right edge of the time range, in ms after the run's first beat. */
    readonly toMs?: number;
    parts?: Parts<"root" | "expected" | "trace" | "point" | "label">;
};
/**
 * The live pitch trace against the written notes: written notes are hollow
 * dashed bars, the live pitch a solid trace, pitches up the page and time to
 * the right. Readings are shifted by `latencyMs` so they line up with the
 * notes on the click's clock. Without a live reading yet, it still draws the
 * expected notes.
 */
export declare function PitchTrace({ expected, readings, latencyMs, height, fromMs, toMs, parts }: PitchTraceProps): import("react").JSX.Element;
