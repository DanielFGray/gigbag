/**
 * Live single-note pitch tracking for the capture worklet's mic blocks.
 *
 * The saved take is graded from basic-pitch; this tracker exists only for
 * feedback while the player plays: the pitch trace and the tuner. It never
 * feeds the timing session or the grade.
 *
 * The tracker is YIN (de Cheveigné & Kawahara, JASA 2002): the squared
 * difference of the newest window against itself at each lag, normalised by
 * its running mean (the cumulative mean normalised difference function), and
 * the first lag under the threshold, refined by parabolic interpolation.
 * The signal is boxcar-averaged down to about 24 kHz first, which cuts the
 * work while keeping guitar pitch well below Nyquist. A reading is computed at
 * most every 10 ms once the 37 ms history buffer has filled, so a new note is
 * answered within about 50 ms.
 */
/** What the tracker heard at one moment. */
export interface Pitch {
    /** Fundamental frequency in Hz. */
    readonly hz: number;
    /** Fractional MIDI note number: A4 is 69, 440 Hz. */
    readonly midi: number;
    /** YIN's clarity, 0 to 1: 1 is a perfectly periodic waveform. */
    readonly clarity: number;
}
/** A pitch timed on the AudioContext frame clock. */
export interface PitchReading extends Pitch {
    /** Context frame just past the newest sample the reading used. */
    readonly frame: number;
}
/** A pitch on a take's clock, for a trace or a tuner. */
export interface PitchPoint extends Pitch {
    /** Milliseconds after the run's first beat, like `Note.atMs`; includes speaker-to-mic latency. */
    readonly atMs: number;
}
export declare class PitchTracker {
    readonly sampleRate: number;
    private readonly analysisRate;
    private readonly decimation;
    private readonly windowSize;
    private readonly maxLag;
    private readonly minLag;
    private readonly hop;
    private readonly bufferSize;
    private readonly ring;
    /** Chronological copy of the ring for analysis, oldest first. */
    private readonly window;
    /** One lag longer than `maxLag`, to tell a dip at `maxLag` from a slope that falls on past it. */
    private readonly difference;
    private readonly normalised;
    private position;
    private filled;
    private decimationCount;
    private decimationSum;
    private untilAnalysis;
    private nextFrame;
    constructor(sampleRate: number);
    /**
     * Adds the next block of mic samples, starting at context frame `start`,
     * and returns the pitch readings completed in the block. A gap in the stream
     * starts the analysis afresh rather than joining the two sides of the gap.
     */
    push(samples: Float32Array, start: number): Array<PitchReading>;
    private analyse;
    private reset;
}
