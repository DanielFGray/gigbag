import type { RecordedTake } from "../click/recording.ts";
import type { PitchNote } from "./pitch-notes.ts";
/**
 * Transcribes a finished take with basic-pitch in a browser module worker
 * (docs/design/score-practice.md, "Pitch"). The model and its wasm runtime are
 * served by the kit's Vite plugin under `/gigbag/pitch/`; the worker itself is
 * served at `/gigbag/pitch-worker.js`. Nothing here runs on a server: it
 * touches `Worker` only when called in the browser.
 */
export declare const PITCH_WORKER_PATH = "/gigbag/pitch-worker.js";
export declare const PITCH_MODEL_PATH = "/gigbag/pitch/model/model.json";
export declare const PITCH_WASM_PATH = "/gigbag/pitch/wasm/";
export interface TranscribeOptions {
    readonly workerUrl?: string;
    readonly modelUrl?: string;
    readonly wasmPath?: string;
    readonly onProgress?: (fraction: number) => void;
}
export interface PitchWorkerRequest {
    readonly samples: Float32Array;
    readonly sampleRate: number;
    readonly modelUrl: string;
    readonly wasmPath: string;
}
export type PitchWorkerMessage = {
    readonly type: "progress";
    readonly value: number;
} | {
    readonly type: "done";
    readonly notes: ReadonlyArray<PitchNote>;
} | {
    readonly type: "error";
    readonly message: string;
};
/** Transcribes mono audio; note times count from the start of `samples`, in ms. */
export declare function transcribeAudio(samples: Float32Array, sampleRate: number, options?: TranscribeOptions): Promise<ReadonlyArray<PitchNote>>;
/**
 * Transcribes a recorded take and puts its note times on the take's click
 * clock, after the measured latency, like an aligned onset's `playedMs`. The
 * take's WAV is the mono 16-bit PCM `TakeRecorder` writes.
 */
/** The clock facts a recorded take gives, which place its notes on the click clock. */
export interface ClockedTake {
    readonly audioStartFrame: number;
    readonly click: {
        readonly startFrame: number;
    };
    readonly latency: {
        readonly measuredMs: number | null;
    };
}
export declare function transcribeTake(take: Pick<RecordedTake, "audio" | "sampleRate"> & ClockedTake, options?: TranscribeOptions): Promise<ReadonlyArray<PitchNote>>;
/** Moves note times from the start of the audio to the take's click clock after latency, like `playedMs`. */
export declare function notesOnTakeClock(notes: ReadonlyArray<PitchNote>, take: ClockedTake, sampleRate: number): ReadonlyArray<PitchNote>;
/** The mono samples and sample rate of a 16-bit PCM WAV file. */
export declare function pcmWav(buffer: ArrayBuffer): {
    readonly samples: Float32Array;
    readonly sampleRate: number;
};
