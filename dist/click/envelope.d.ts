/**
 * A take's loudness envelope: one level each 10 ms on the click's clock (time
 * 0 is the first beat after the count-in as the player heard it, with the
 * speaker-to-mic latency removed). A level is the RMS of its window in dBFS
 * from ENVELOPE_FLOOR_DB to 0, quantised to 6 bits and stored as one base64url
 * character, so a minute is 6000 bytes. It is a loudness trace, not audio, and
 * cannot be played back.
 */
export declare const ENVELOPE_HZ = 100;
export declare const ENVELOPE_INTERVAL_MS: number;
export declare const ENVELOPE_FLOOR_DB = -60;
/** A take's mic loudness, JSON-serializable and plain data. */
export interface Envelope {
    readonly rateHz: typeof ENVELOPE_HZ;
    /**
     * One base64url character per 10 ms, oldest first: A is silence or quieter
     * than ENVELOPE_FLOOR_DB, and _ is 0 dBFS.
     */
    readonly levels: string;
}
export declare const EMPTY_ENVELOPE: Envelope;
/** The envelope's levels as dBFS, one per ENVELOPE_INTERVAL_MS. */
export declare const envelopeDb: (envelope: Envelope) => Array<number>;
/**
 * Builds an Envelope from the mic's blocks and the session's latency. Blocks
 * that arrive before the latency is known are held back to a second before the
 * run's start, so the bins are aligned on time 0 once the latency is set.
 */
export declare class EnvelopeBuilder {
    private readonly sampleRate;
    private readonly startFrame;
    private readonly stepFrames;
    private base;
    private buffered;
    /** The frame at which the next sample to add starts. */
    private nextFrame;
    private bin;
    private binStart;
    private binEnd;
    /** Sum of squared samples in the current bin; missing frames count as silence. */
    private sum;
    constructor(sampleRate: number, startFrame: number);
    /** Adds a mic block and returns the levels it completes (none before the latency is set). */
    push(samples: Float32Array, start: number): string;
    /**
     * Starts the clock at the run's first beat as the mic heard it, `latencyMs`
     * after it was scheduled, and returns the levels the buffered blocks complete.
     */
    setLatency(latencyMs: number): string;
    private buffer;
    private add;
    private finish;
}
