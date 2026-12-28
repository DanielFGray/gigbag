import { type Clicks, type CountIn } from "./clicks.ts";
import type { ClickEvent } from "./engine.ts";
import { type Take } from "./take.ts";
/**
 * A take with its audio: the mic's blocks on the click's own clock, and what a grader needs to line them up with
 * the written notes. Frames are AudioContext frames.
 */
export interface RecordedTake {
    /** 16-bit mono WAV; a dropout is silence, so a sample's place in the file is its place on the clock. */
    readonly audio: Blob;
    readonly sampleRate: number;
    /** The frame of the audio's first sample. */
    readonly audioStartFrame: number;
    readonly click: {
        /** The count-in: its clicks are the first `countIn.beats` of `clickFrames`. */
        readonly countIn: CountIn;
        /** The frame of the run's first beat, which `scoreOnsets` counts from. */
        readonly startFrame: number;
        /** The frame of every click that sounded, the count-in's first being 0. */
        readonly clickFrames: ReadonlyArray<number>;
    };
    readonly latency: {
        readonly measuredMs: number | null;
        readonly reportedMs: number | null;
    };
    readonly device: string | null;
    readonly dropouts: number;
    /** The kit's own note starts for this take (Note events). */
    readonly notesMs: ReadonlyArray<number>;
}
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
/** The samples of a `RecordedTake`'s audio, which this module writes: 16-bit, in the machine's byte order. */
export declare const pcmOf: (audio: Blob) => Promise<Int16Array<ArrayBuffer>>;
