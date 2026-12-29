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
export declare const ReviewState: Schema.Struct<{
    readonly adjustments: Schema.Struct<{
        readonly shift: Schema.Finite;
        readonly grids: Schema.$Array<Schema.Struct<{
            readonly bar: Schema.Finite;
            readonly beat: Schema.Finite;
            readonly grid: Schema.Literals<readonly ["16ths", "beat-3", "beat-5", "beat-6"]>;
        }>>;
        readonly fixes: Schema.$ReadonlyMap<Schema.Finite, Schema.Struct<{
            readonly shape: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly string: Schema.Finite;
                readonly fret: Schema.Finite;
            }>>>;
            readonly chord: Schema.optionalKey<Schema.NullOr<Schema.String>>;
        }>>;
    }>;
    readonly selectedMs: Schema.NullOr<Schema.Finite>;
    readonly heard: Schema.NullOr<Schema.$Array<Schema.Struct<{
        readonly atMs: Schema.Finite;
        readonly durationMs: Schema.Finite;
        readonly pitch: Schema.Finite;
        readonly amplitude: Schema.Finite;
        readonly contourCents: Schema.$Array<Schema.Finite>;
    }>>>;
}>;
export type ReviewState = typeof ReviewState.Type;
declare const KeptTake: Schema.Struct<{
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
    /** Tells this take from any other kept under the same key, in this tab or another. */
    readonly id: Schema.String;
    readonly review: Schema.Struct<{
        readonly adjustments: Schema.Struct<{
            readonly shift: Schema.Finite;
            readonly grids: Schema.$Array<Schema.Struct<{
                readonly bar: Schema.Finite;
                readonly beat: Schema.Finite;
                readonly grid: Schema.Literals<readonly ["16ths", "beat-3", "beat-5", "beat-6"]>;
            }>>;
            readonly fixes: Schema.$ReadonlyMap<Schema.Finite, Schema.Struct<{
                readonly shape: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly string: Schema.Finite;
                    readonly fret: Schema.Finite;
                }>>>;
                readonly chord: Schema.optionalKey<Schema.NullOr<Schema.String>>;
            }>>;
        }>;
        readonly selectedMs: Schema.NullOr<Schema.Finite>;
        readonly heard: Schema.NullOr<Schema.$Array<Schema.Struct<{
            readonly atMs: Schema.Finite;
            readonly durationMs: Schema.Finite;
            readonly pitch: Schema.Finite;
            readonly amplitude: Schema.Finite;
            readonly contourCents: Schema.$Array<Schema.Finite>;
        }>>>;
    }>;
}>;
export type KeptTake = typeof KeptTake.Type;
/** A recorded take and the bars of the score it was played for. */
export type EditorTake = typeof EditorTake.Type;
/** A take just recorded, with an id of its own and nothing heard or corrected yet. */
export declare const newTake: (take: EditorTake) => KeptTake;
declare const TakeStoreError_base: Schema.Class<TakeStoreError, Schema.TaggedStruct<"TakeStoreError", {
    readonly cause: Schema.Defect;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
/** Why the take could not be kept, read or removed. */
export declare class TakeStoreError extends TakeStoreError_base {
}
/** Keeps `take` under `key`, in place of any take kept there. */
export declare const keepTake: (key: string, take: KeptTake) => Effect.Effect<IDBValidKey, TakeStoreError, never>;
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
    readonly id: string;
    readonly review: {
        readonly adjustments: {
            readonly shift: number;
            readonly grids: readonly {
                readonly bar: number;
                readonly beat: number;
                readonly grid: "16ths" | "beat-3" | "beat-5" | "beat-6";
            }[];
            readonly fixes: ReadonlyMap<number, {
                readonly shape?: readonly {
                    readonly string: number;
                    readonly fret: number;
                }[] | undefined;
                readonly chord?: string | null | undefined;
            }>;
        };
        readonly selectedMs: number | null;
        readonly heard: readonly {
            readonly atMs: number;
            readonly durationMs: number;
            readonly pitch: number;
            readonly amplitude: number;
            readonly contourCents: readonly number[];
        }[] | null;
    };
}>, TakeStoreError, never>;
/** Keeps a change to the review of the take `id`, and gives whether that take is still the one kept under `key`. */
export declare const keepReview: (key: string, id: string, change: Partial<ReviewState>) => Effect.Effect<boolean, TakeStoreError, never>;
/** Removes the take `id` from under `key`; a take recorded over it stays. */
export declare const dropTake: (key: string, id: string) => Effect.Effect<boolean, TakeStoreError, never>;
export {};
