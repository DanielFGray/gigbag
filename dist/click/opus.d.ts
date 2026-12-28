/**
 * A recorded take's audio as an app saves it: mono Opus at about 32 kbit/s in an Ogg file, starting at the
 * report's time zero (docs/design/score-practice.md, "Saved audio"). The browser's own encoder does the work
 * (WebCodecs `AudioEncoder`), faster than the take played.
 *
 * Opus runs at 48 kHz, so a browser resamples a take captured at another rate. Chromium's resampler makes a
 * 44.1 kHz take's audio about 0.7 ms late, well inside what the onset detector can tell apart.
 */
import { Effect, Schema } from "effect";
import { type RecordedTake } from "./recording.ts";
declare const OpusError_base: Schema.Class<OpusError, Schema.TaggedStruct<"OpusError", {
    readonly message: Schema.String;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
export declare class OpusError extends OpusError_base {
}
/**
 * The take's audio from the run's first beat as the player heard it: `latency.measuredMs` after
 * `click.startFrame`. So a note at `ms` in the report is at `ms` in this audio. The count-in, and anything a
 * player did before the beat, is cut. Fails on a take with no measured latency, which has no report either.
 */
export declare const encodeOpus: (take: RecordedTake) => Effect.Effect<Blob, OpusError, never>;
export {};
