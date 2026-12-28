import { Iterable } from "effect";
import { playOrder } from "./clicks.js";
import { NEW_TAKE, takeStep } from "./take.js";
/** Gathers one run of `clickTrack` with `listen` into a `RecordedTake`. One recorder per run. */
export class TakeRecorder {
    /** What the run has heard so far, for the status line. */
    take = NEW_TAKE;
    plan = null;
    blocks = [];
    hear(event) {
        if (event._tag === "Started")
            this.plan = event.plan;
        // The engine shares the block with its analysis: keep a copy.
        if (event._tag === "Captured")
            this.blocks.push({ start: event.start, samples: event.samples.slice() });
        this.take = takeStep(this.take, event);
        return this.take;
    }
    /** The take as recorded so far, `clicks` being what the run played; null when the mic gave no audio. */
    finish(clicks) {
        const { plan, blocks, take } = this;
        if (plan === null || blocks.length === 0)
            return null;
        const { sampleRate } = plan;
        const audioStartFrame = blocks[0].start;
        return {
            audio: wavOf(blocks, sampleRate),
            sampleRate,
            audioStartFrame,
            click: {
                countIn: clicks.countIn,
                startFrame: plan.startFrame,
                // The frames as the engine places them, up to the click that last sounded.
                clickFrames: Array.from(Iterable.take(playOrder(clicks), (take.beat ?? -1) + 1), (click) => plan.firstClick + Math.round(click.seconds * sampleRate)),
            },
            latency: { measuredMs: take.latencyMs, reportedMs: take.reportedLatencyMs },
            device: take.device,
            dropouts: take.dropouts,
            notesMs: take.notesMs,
        };
    }
}
const WAV_HEADER_BYTES = 44;
/** The samples of a `RecordedTake`'s audio, which this module writes: 16-bit, in the machine's byte order. */
export const pcmOf = async (audio) => new Int16Array(await audio.slice(WAV_HEADER_BYTES).arrayBuffer());
/** The blocks as one WAV from the first block's frame. */
const wavOf = (blocks, sampleRate) => {
    const startFrame = blocks[0].start;
    const last = blocks.at(-1);
    const pcm = new Int16Array(last.start + last.samples.length - startFrame);
    for (const block of blocks)
        block.samples.forEach((sample, i) => {
            pcm[block.start - startFrame + i] = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
        });
    const header = new DataView(new ArrayBuffer(WAV_HEADER_BYTES));
    const text = (at, s) => new TextEncoder().encode(s).forEach((byte, i) => header.setUint8(at + i, byte));
    text(0, "RIFF");
    header.setUint32(4, 36 + pcm.byteLength, true);
    text(8, "WAVE");
    text(12, "fmt ");
    header.setUint32(16, 16, true);
    header.setUint16(20, 1, true);
    header.setUint16(22, 1, true);
    header.setUint32(24, sampleRate, true);
    header.setUint32(28, sampleRate * 2, true);
    header.setUint16(32, 2, true);
    header.setUint16(34, 16, true);
    text(36, "data");
    header.setUint32(40, pcm.byteLength, true);
    return new Blob([header, pcm], { type: "audio/wav" });
};
