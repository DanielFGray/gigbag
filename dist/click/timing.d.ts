/**
 * Turns frames into timing. The mic hears the click and the player on one
 * clock, so a note's error is its arrival minus the click's arrival. Output
 * and input latency appear in both and cancel out.
 */
/** Notes per beat that the player aims at: 1 for quarter notes at a 4/4 beat, 2 for eighths, and so on. */
export type Subdivision = 1 | 2 | 3 | 4;
/** A time signature, as a master bar of the score gives it (`timeSignatureNumerator` over `timeSignatureDenominator`). */
export interface TimeSignature {
    readonly numerator: number;
    readonly denominator: number;
    /** The beat groups the score writes for the bar (its beaming), as lengths in 16th notes that fill it. */
    readonly grouping?: ReadonlyArray<number>;
}
/**
 * The click options a time signature implies. A simple meter clicks each written beat: the numerator, with
 * `subdivision` 1. A compound meter (an eighth or shorter denominator, and a numerator of 6, 9, 12, 18 and so on)
 * clicks its dotted beats, a third of the numerator, with `subdivision` 3 to score the eighths inside each. 3/8 has
 * one dotted beat per bar, which is too few to click, so it counts as simple. 15/8 and 15/16 count as odd meters,
 * not compound: every written beat clicks (`beatGroups` gives their accents).
 */
export declare const clickOptionsOfTimeSignature: ({ numerator, denominator, }: TimeSignature) => {
    readonly beatsPerBar: number;
    readonly subdivision: Subdivision;
};
/**
 * The groups a bar of the meter falls into, as lengths in 16th notes: the score's `grouping` when it has one,
 * otherwise the dotted beats of a compound meter, 2s ending in a 3 for an odd meter of 5 beats or more, and the
 * whole bar for the rest. The click accents where they start, and a take's note values show them.
 */
export declare const beatGroups: (meter: TimeSignature) => ReadonlyArray<number>;
export interface Hit {
    /** Signed error in milliseconds: negative is early, positive is late. */
    readonly offsetMs: number;
    /** Beats since the first beat after the count-in. */
    readonly beat: number;
    /** Which note within the beat the hit aimed at, from 0. */
    readonly step: number;
}
/**
 * Places a note on the nearest grid point. `atMs` is the note's time after
 * the first beat after the count-in, as the mic heard that beat.
 */
export declare const placeHit: (atMs: number, beatMs: number, subdivision: Subdivision) => Hit;
export declare const clickBias: (sampleRate: number) => number;
export declare const median: (values: ReadonlyArray<number>) => number;
export interface Summary {
    readonly count: number;
    /** Mean error: negative means the player rushes, positive means the player drags. */
    readonly meanMs: number;
    /** Standard deviation of the error: how consistent the player is. */
    readonly spreadMs: number;
    /** Share of hits within ±10 ms, from 0 to 1. */
    readonly tight: number;
}
export declare const TIGHT_MS = 10;
export declare const summarize: (hits: ReadonlyArray<Pick<Hit, "offsetMs">>) => Summary;
