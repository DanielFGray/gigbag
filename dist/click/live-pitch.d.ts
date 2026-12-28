import type { PitchPoint } from "./pitch.ts";
/**
 * The live pitch of a take, read apart from the take (`useClickTrack` returns it). Readings come up to 100 times a
 * second, so only the parts that show them subscribe: `Tuner` and `PitchTrace`.
 */
export interface LivePitch {
    readonly subscribe: (listener: () => void) => () => void;
    /** The newest readings, oldest first; at most `KEPT_READINGS`. */
    readonly getReadings: () => ReadonlyArray<PitchPoint>;
}
/** The readings kept: 30 s of unbroken sound. Older ones are dropped, so a long session costs no more than a short one. */
export declare const KEPT_READINGS = 3000;
/** The readings so far. The component that calls this renders again on each reading. */
export declare function usePitchReadings(pitch: LivePitch): ReadonlyArray<PitchPoint>;
/** Gathers the engine's Pitch events. An app that runs `clickTrack` without the hook feeds one itself. */
export declare class PitchFeed implements LivePitch {
    private readings;
    private readonly listeners;
    readonly subscribe: (listener: () => void) => (() => void);
    readonly getReadings: () => ReadonlyArray<PitchPoint>;
    add(reading: PitchPoint): void;
    clear(): void;
    private set;
}
