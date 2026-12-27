/** When the count-in clicks sound and when the run starts, in AudioContext frames. */
export interface SessionPlan {
    readonly sampleRate: number;
    /** Context frame at which the first count-in click is scheduled. */
    readonly firstClick: number;
    /** The count-in's beat, which is steady. */
    readonly framesPerBeat: number;
    readonly countInBeats: number;
    /**
     * Context frame of the run's first beat, from which notes are timed. On a
     * steady click it is the click after the count-in; before a pick-up that
     * starts off the beat it falls between clicks.
     */
    readonly startFrame: number;
}
export type SessionEvent = 
/** `clickLeak` is the instrument-band flux of a click alone (Listener.clickLeak), reported to compare rooms and speakers. */
{
    readonly _tag: "MeasuredLatency";
    readonly latencyMs: number;
    readonly clickLeak: number;
}
/** Too few count-in clicks reached the mic to measure the latency. Notes still follow. */
 | {
    readonly _tag: "MissedClick";
}
/**
 * A note start, `atMs` after the moment the first beat after the count-in
 * was scheduled to sound. The time includes the speaker-to-mic latency:
 * subtract it to place the note against the click the player heard.
 */
 | {
    readonly _tag: "Note";
    readonly atMs: number;
}
/** The mic stream skipped `frames` frames. Notes just after the gap may be missed. */
 | {
    readonly _tag: "Dropout";
    readonly frames: number;
};
export declare class Session {
    private readonly plan;
    private listener;
    private readonly bias;
    private readonly candidates;
    private readonly centers;
    private nextClick;
    /** The frame from which notes count, once the count-in is over. */
    private earliest;
    private readonly waiting;
    /** Heard count-in clicks whose leak the listener cannot measure yet. */
    private readonly unmeasuredLeaks;
    private readonly clickLeaks;
    constructor(plan: SessionPlan);
    /** The context frame at which count-in click `beat` is scheduled, the first being 0. */
    static clickFrame(plan: SessionPlan, beat: number): number;
    hear(samples: Float32Array, start: number): Array<SessionEvent>;
    private endCountIn;
    /**
     * Candidate latencies and arrivals for the next count-in click, once the mic
     * has had time to hear it. Searches the full window so a stray beat-0
     * transient cannot blind calibration, and also searches narrowly around each
     * previously seen latency center so a loud transient later in the beat does
     * not mask a real click.
     */
    private measureNextClick;
    private searchRadius;
    /**
     * Measures the leak of each heard count-in click once the listener has
     * analysed past it. The median keeps a stray note in the count-in from
     * raising the note threshold.
     */
    private measureLeaks;
    private clickLeak;
}
