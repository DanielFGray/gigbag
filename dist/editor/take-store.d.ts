/**
 * The take under review, kept in this browser's IndexedDB under a key the app
 * chooses, so that a reload does not lose it. This is the only place the kit
 * writes a take's audio; nothing here or in the review sends it anywhere.
 * Browser only.
 */
import { Effect, Option, Schema } from "effect";
declare const EditorTake: Schema.Struct<{
    /** What `TakeRecorder.finish` gave. */
    readonly recorded: Schema.Struct<{
        readonly audio: Schema.instanceOf<Blob, unknown>;
        readonly sampleRate: Schema.Finite;
        readonly audioStartFrame: Schema.Finite;
        readonly click: Schema.Struct<{
            readonly countIn: Schema.Struct<{
                readonly beats: Schema.Finite;
                readonly beatsPerBar: Schema.Finite;
                readonly accents: Schema.$Array<Schema.Finite>;
                readonly secondsPerBeat: Schema.Finite;
            }>;
            readonly startFrame: Schema.Finite;
            readonly clickFrames: Schema.$Array<Schema.Finite>;
        }>;
        readonly latency: Schema.Struct<{
            readonly measuredMs: Schema.NullOr<Schema.Finite>;
            readonly reportedMs: Schema.NullOr<Schema.Finite>;
        }>;
        readonly device: Schema.NullOr<Schema.String>;
        readonly dropouts: Schema.Finite;
        readonly notesMs: Schema.$Array<Schema.Finite>;
    }>;
    /** The track it was played for, as an index into the score's tracks. */
    readonly track: Schema.Finite;
    /** The bars it was played over, from 0, both ends included. */
    readonly bars: Schema.Struct<{
        readonly first: Schema.Finite;
        readonly last: Schema.Finite;
    }>;
}>;
/** A recorded take and the bars of the score it was played for. */
export type EditorTake = typeof EditorTake.Type;
declare const TakeStoreError_base: Schema.Class<TakeStoreError, Schema.TaggedStruct<"TakeStoreError", {
    readonly cause: Schema.Defect;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
/** Why the take could not be kept, read or removed. */
export declare class TakeStoreError extends TakeStoreError_base {
}
/** Keeps `take` under `key`, in place of any take kept there. */
export declare const keepTake: (key: string, take: EditorTake) => Effect.Effect<IDBValidKey, TakeStoreError, never>;
/** The take kept under `key`, if any. */
export declare const keptTake: (key: string) => Effect.Effect<Option.Option<{
    readonly recorded: {
        readonly audio: Blob;
        readonly sampleRate: number;
        readonly audioStartFrame: number;
        readonly click: {
            readonly countIn: {
                readonly beats: number;
                readonly beatsPerBar: number;
                readonly accents: readonly number[];
                readonly secondsPerBeat: number;
            };
            readonly startFrame: number;
            readonly clickFrames: readonly number[];
        };
        readonly latency: {
            readonly measuredMs: number | null;
            readonly reportedMs: number | null;
        };
        readonly device: string | null;
        readonly dropouts: number;
        readonly notesMs: readonly number[];
    };
    readonly track: number;
    readonly bars: {
        readonly first: number;
        readonly last: number;
    };
}>, TakeStoreError, never>;
/** Removes the take kept under `key`. */
export declare const dropTake: (key: string) => Effect.Effect<undefined, TakeStoreError, never>;
export {};
