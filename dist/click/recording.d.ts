import { Schema } from "effect";
import { type Clicks } from "./clicks.ts";
import type { ClickEvent } from "./engine.ts";
import { type Take } from "./take.ts";
/**
 * A take with its audio: the mic's blocks on the click's own clock, and what a grader needs to line them up with
 * the written notes. Frames are AudioContext frames. A schema, so that an app which stores a take reads back every
 * field of it.
 */
export declare const RecordedTake: Schema.Struct<{
    /** 16-bit mono WAV; a dropout is silence, so a sample's place in the file is its place on the clock. */
    readonly audio: Schema.instanceOf<Blob, unknown>;
    readonly sampleRate: Schema.Finite;
    /** The frame of the audio's first sample. */
    readonly audioStartFrame: Schema.Finite;
    readonly click: Schema.Struct<{
        /** The count-in: its clicks are the first `countIn.beats` of `clickFrames`. */
        readonly countIn: Schema.Struct<{
            readonly beats: Schema.Finite;
            readonly beatsPerBar: Schema.Finite;
            readonly accents: Schema.$Array<Schema.Finite>;
            readonly secondsPerBeat: Schema.Finite;
        }>;
        /** The frame of the run's first beat, which `scoreOnsets` counts from. */
        readonly startFrame: Schema.Finite;
        /** The frame of every click that sounded, the count-in's first being 0. */
        readonly clickFrames: Schema.$Array<Schema.Finite>;
    }>;
    readonly latency: Schema.Struct<{
        readonly measuredMs: Schema.NullOr<Schema.Finite>;
        readonly reportedMs: Schema.NullOr<Schema.Finite>;
    }>;
    readonly device: Schema.NullOr<Schema.String>;
    readonly dropouts: Schema.Finite;
    /** The kit's own note starts for this take (Note events). */
    readonly notesMs: Schema.$Array<Schema.Finite>;
}>;
export type RecordedTake = typeof RecordedTake.Type;
/** Gathers one run of `clickTrack` with `listen` into a `RecordedTake`. One recorder per run. */
export declare class TakeRecorder {
    /** What the run has heard so far, for the status line. */
    take: Take;
    private plan;
    private readonly blocks;
    hear(event: ClickEvent): Take;
    /** The take as recorded so far, `clicks` being what the run played; null when the mic gave no audio. */
    finish(clicks: Clicks): RecordedTake | null;
}
