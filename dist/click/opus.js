/**
 * A recorded take's audio as an app saves it: mono Opus at about 32 kbit/s in an Ogg file, starting at the
 * report's time zero (docs/design/score-practice.md, "Saved audio"). The browser's own encoder does the work
 * (WebCodecs `AudioEncoder`), faster than the take played.
 *
 * Opus runs at 48 kHz, so a browser resamples a take captured at another rate. Chromium's resampler makes a
 * 44.1 kHz take's audio about 0.7 ms late, well inside what the onset detector can tell apart.
 */
import { Effect, Schema } from "effect";
import { oggOpus } from "./ogg.js";
import { pcmOf } from "./recording.js";
export class OpusError extends Schema.TaggedError()("OpusError", {
    message: Schema.String,
}) {
}
/**
 * The take's audio from the run's first beat as the player heard it: `latency.measuredMs` after
 * `click.startFrame`. So a note at `ms` in the report is at `ms` in this audio. The count-in, and anything a
 * player did before the beat, is cut. Fails on a take with no measured latency, which has no report either.
 */
export const encodeOpus = Effect.fn("encodeOpus")(function* (take) {
    const { measuredMs } = take.latency;
    if (measuredMs === null)
        return yield* new OpusError({
            message: "This take's delay was not measured, so its audio cannot be lined up.",
        });
    const { sampleRate } = take;
    const timeZero = take.click.startFrame + Math.round((measuredMs / 1000) * sampleRate);
    const recorded = yield* Effect.promise(() => pcmOf(take.audio));
    const skip = timeZero - take.audioStartFrame;
    const length = recorded.length - skip;
    if (length <= 0)
        return yield* new OpusError({ message: "This take stopped before its first beat." });
    // Silence after the take, so the encoder's lead-in does not push the last samples out of its last packet.
    const input = new Int16Array(length + Math.ceil(PADDING_SECONDS * sampleRate));
    input.set(recorded.subarray(Math.max(0, skip)), Math.max(0, -skip));
    const config = {
        codec: "opus",
        sampleRate,
        numberOfChannels: 1,
        bitrate: BITRATE,
        opus: { frameDuration: PACKET_MICROSECONDS },
    };
    const unsupported = new OpusError({ message: "This browser cannot encode Opus audio." });
    // Older browsers have no WebCodecs.
    if (typeof AudioEncoder === "undefined")
        return yield* unsupported;
    const { supported } = yield* Effect.tryPromise({
        try: () => AudioEncoder.isConfigSupported(config),
        catch: () => unsupported,
    });
    if (supported !== true)
        return yield* unsupported;
    const packets = [];
    let head;
    let failure;
    const encoder = yield* Effect.acquireRelease(Effect.sync(() => new AudioEncoder({
        output: (chunk, metadata) => {
            const description = metadata?.decoderConfig?.description;
            if (description !== undefined)
                head = bytesOf(description);
            const data = new Uint8Array(chunk.byteLength);
            chunk.copyTo(data);
            packets.push({ data, samples: (PACKET_MICROSECONDS * OPUS_RATE) / 1_000_000 });
        },
        error: (error) => {
            failure = error;
        },
    })), (encoder) => Effect.sync(() => {
        if (encoder.state !== "closed")
            encoder.close();
    }));
    yield* Effect.tryPromise({
        try: async () => {
            encoder.configure(config);
            const audio = new AudioData({
                format: "s16",
                sampleRate,
                numberOfChannels: 1,
                numberOfFrames: input.length,
                timestamp: 0,
                data: input,
            });
            encoder.encode(audio);
            audio.close();
            await encoder.flush();
        },
        catch: (cause) => new OpusError({ message: `The audio could not be encoded: ${String(failure ?? cause)}` }),
    });
    if (head === undefined)
        return yield* new OpusError({ message: "This browser's Opus encoder does not say where its audio starts." });
    return oggOpus(head, packets, Math.round((length * OPUS_RATE) / sampleRate));
}, Effect.scoped);
const BITRATE = 32_000;
/** Ogg Opus counts time at 48 kHz whatever the take's own rate. */
const OPUS_RATE = 48_000;
const PACKET_MICROSECONDS = 20_000;
const PADDING_SECONDS = 0.1;
const bytesOf = (source) => ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice()
    : new Uint8Array(source).slice();
