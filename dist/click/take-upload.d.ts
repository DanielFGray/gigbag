/**
 * Sends a take's audio and its report from the browser to a server, and reads them there. One module holds both
 * ends, so the form's fields have one owner. Where the files are stored, and for how long, is the server's.
 */
import { Effect, Schema } from "effect";
export interface TakeUpload {
    /** The take's file name without an extension. */
    readonly name: string;
    readonly audio: Blob;
    /** Stored as JSON beside the audio. */
    readonly report: unknown;
    /** The score played, when the server has no copy of its own. */
    readonly score?: File;
}
export interface TakeFile {
    /** A plain file name: it has no directory part and does not start with a dot. */
    readonly name: string;
    readonly content: Blob;
}
declare const TakeUploadError_base: Schema.Class<TakeUploadError, Schema.TaggedStruct<"TakeUploadError", {
    readonly message: Schema.String;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
export declare class TakeUploadError extends TakeUploadError_base {
}
/** POSTs the take to `url`. A refusal fails with the server's own words. */
export declare const uploadTake: (url: string, upload: TakeUpload) => Effect.Effect<undefined, TakeUploadError, never>;
/**
 * The files of an uploaded take: the audio, the report and the score when one was sent, all named after the take.
 * A form that is not a take, or a name that could leave the folder it is written to, fails.
 */
export declare const readTakeUpload: (request: Request) => Effect.Effect<TakeFile[], TakeUploadError, never>;
export {};
