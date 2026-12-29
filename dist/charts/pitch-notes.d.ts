import { Schema } from "effect";
/**
 * One note basic-pitch heard, with the part of the take it sounds in and its
 * pitch contour (docs/design/score-practice.md, "Pitch"). Times count from
 * the start of the audio, in ms, on the take's clock after `transcribeTake`
 * maps them. `pitch` is the nearest MIDI note; `contourCents` is the pitch
 * deviation from `pitch` in cents, one value per analysis frame, or empty when
 * the model gave no contour there.
 */
export declare const PitchNote: Schema.Struct<{
    readonly atMs: Schema.Finite;
    readonly durationMs: Schema.Finite;
    readonly pitch: Schema.Finite;
    readonly amplitude: Schema.Finite;
    readonly contourCents: Schema.$Array<Schema.Finite>;
}>;
export type PitchNote = typeof PitchNote.Type;
/** The sample rate basic-pitch's model takes. */
export declare const PITCH_SAMPLE_RATE = 22050;
/**
 * Resamples mono audio to the model's 22.05 kHz with a windowed-sinc low pass,
 * so a 44.1 or 48 kHz take does not alias high partials into false notes.
 */
export declare function resampleForPitch(samples: Float32Array, sampleRate: number): Float32Array;
/** The part of basic-pitch the take pipeline calls: its model evaluation. */
export interface PitchEvaluator {
    evaluateModel(audio: Float32Array, onComplete: (frames: number[][], onsets: number[][], contours: number[][]) => void, onProgress: (fraction: number) => void): Promise<void>;
}
/**
 * The one owner of turning a take's samples into transcribed notes: resample
 * to the model's rate, run the model, gather its output rows, and read them
 * as notes. The worker and the model tests both call this.
 */
export declare function transcribePitch(evaluator: PitchEvaluator, samples: Float32Array, sampleRate: number, onProgress?: (fraction: number) => void): Promise<ReadonlyArray<PitchNote>>;
/**
 * Turns basic-pitch's model output into notes. `frames`, `onsets` and
 * `contours` are the rows the model returns (frames per analysis step); the
 * notes are in time order with their contours read from `contours`.
 */
export declare function pitchNotesOf(frames: ReadonlyArray<ReadonlyArray<number>>, onsets: ReadonlyArray<ReadonlyArray<number>>, contours: ReadonlyArray<ReadonlyArray<number>>): ReadonlyArray<PitchNote>;
