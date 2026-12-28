import { type Parts } from "../player/parts.ts";
import { type LivePitch } from "./live-pitch.ts";
/** A written note to play against, such as `ScoreOnset`. Times count from the run's first beat. */
export type ExpectedNote = {
    readonly atMs: number;
    readonly durationMs: number;
    /** MIDI pitches that start here; a chord draws one bar per pitch. */
    readonly pitches: ReadonlyArray<number>;
};
export type PitchTraceProps = {
    /** The written notes, such as `scoreOnsets` of the run. */
    readonly expected: ReadonlyArray<ExpectedNote>;
    /** The hook's `pitch`. The trace reads it itself, so a reading renders only the parts that show it. */
    readonly pitch: LivePitch;
    /**
     * The time shown, in ms after the run's first beat. The app moves it with the take, such as a page of bars at a
     * time from `Take.beat`, so the notes to come also show through a rest. Only what lies inside is drawn.
     */
    readonly fromMs: number;
    readonly toMs: number;
    /** `Take.latencyMs`, taken off each reading; 0 until it is measured. */
    readonly latencyMs: number | null;
    /** The drawing's height in CSS pixels; it fills its container's width. */
    readonly height?: number;
    parts?: Parts<"root" | "expected" | "trace" | "point" | "label">;
};
/**
 * The live pitch against the written notes: written notes are hollow dashed
 * bars, the live pitch a solid trace, higher pitches further up and time to the
 * right. The pitches in view set the vertical range.
 */
export declare function PitchTrace({ expected, pitch, fromMs, toMs, latencyMs, height, parts }: PitchTraceProps): import("react").JSX.Element;
