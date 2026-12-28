import type { ClickEvent } from "./engine.ts";
/** A pitch on a take's clock. */
export interface PitchPoint {
    /** Milliseconds after the run's first beat, like `Note.atMs`; includes speaker-to-mic latency. */
    readonly atMs: number;
    /** Fractional MIDI note number: A4 is 69, 440 Hz. */
    readonly midi: number;
}
/**
 * The live pitch of a take, read apart from the take (`useClickTrack` returns it). Readings come up to 100 times a
 * second, so only the parts that show them subscribe: `Tuner` and `PitchTrace`. The pitch is tracked only while
 * something subscribes.
 */
export interface LivePitch {
    readonly subscribe: (listener: () => void) => () => void;
    /** The newest readings, oldest first; at most `KEPT_READINGS`. They stay after the take stops. */
    readonly getReadings: () => ReadonlyArray<PitchPoint>;
    /** The pitch sounding now; null in silence and once the take stops. */
    readonly getSounding: () => PitchPoint | null;
}
/** The readings kept: 30 s of unbroken sound. Older ones are dropped, so a long session costs no more than a short one. */
export declare const KEPT_READINGS = 3000;
/** The readings so far. The component that calls this renders again as readings come. */
export declare function usePitchReadings(pitch: LivePitch): ReadonlyArray<PitchPoint>;
/** The pitch sounding now, or null. The component that calls this renders again as it changes. */
export declare function useSoundingPitch(pitch: LivePitch): PitchPoint | null;
/** Tracks the pitch of one run of `clickTrack` with `listen`. An app that runs it without the hook feeds one itself. */
export declare class PitchFeed implements LivePitch {
    private run;
    private readings;
    private sounding;
    private readonly listeners;
    readonly subscribe: (listener: () => void) => (() => void);
    readonly getReadings: () => ReadonlyArray<PitchPoint>;
    readonly getSounding: () => PitchPoint | null;
    hear(event: ClickEvent): void;
    /** The run has stopped: nothing sounds any more. */
    end(): void;
    private track;
    private set;
}
