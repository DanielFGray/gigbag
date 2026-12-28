/**
 * An Ogg Opus file (RFC 7845, on the Ogg of RFC 3533) from encoded Opus packets: the container a take is saved
 * in. It states where the sound starts and ends to the sample, so a decoder gives back exactly the samples that
 * went in, without the encoder's lead-in or the padding of its last frame.
 */
import { Effect, Schema } from "effect";
declare const OpusError_base: Schema.Class<OpusError, Schema.TaggedStruct<"OpusError", {
    readonly message: Schema.String;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
/** Why a take has no Opus file, in words for the player. */
export declare class OpusError extends OpusError_base {
}
export interface OpusPacket {
    readonly data: Uint8Array;
    /** How long the packet plays, in samples at 48 kHz, Ogg Opus's clock. */
    readonly samples: number;
}
/**
 * `head` is the encoder's OpusHead, which says how many samples of lead-in (its pre-skip) a decoder drops.
 * `length` is how many samples at 48 kHz play after them; the packets must hold at least the two together, and
 * those after that point are left out. Fails when they hold less.
 */
export declare const oggOpus: (head: Uint8Array<ArrayBufferLike>, packets: readonly OpusPacket[], length: number) => Effect.Effect<Blob, OpusError, never>;
export {};
