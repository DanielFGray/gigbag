/**
 * Tuning targets and the words a tuner shows. Guitar tuning picks the nearest
 * standard string, so a player tuning one string sees its name and how far
 * off it is; chromatic picks the nearest semitone. Positive cents are sharp.
 */
export type TuningMode = "guitar" | "chromatic";
/** One string of standard guitar tuning. */
export interface GuitarString {
    /** MIDI note number: E2 is 40, A4 is 69. */
    readonly midi: number;
    /** The note with its octave, such as `E2`. */
    readonly name: string;
    /** What the player calls the string, such as `6th string`. */
    readonly label: string;
}
/** Standard guitar tuning, lowest string first: E2 A2 D3 G3 B3 E4. */
export declare const GUITAR_STANDARD_TUNING: ReadonlyArray<GuitarString>;
/** The target note's name, in sharps, with octave: MIDI 60 is C4, 69 is A4. */
export declare const noteName: (midi: number) => string;
/** How close to the target counts as in tune, in cents either side. */
export declare const IN_TUNE_CENTS = 5;
/** What the player should do with a pitch at `cents` from its target. */
export declare const tuningStatus: (cents: number) => string;
/** A signed cents reading with its unit: `+12 cents`, `−4 cents`, `±0 cents`. */
export declare const signedCents: (cents: number) => string;
/** A pitch compared with what `mode` tunes it to. */
export interface TunedPitch {
    /** The input frequency. */
    readonly hz: number;
    /** The input's fractional MIDI note number. */
    readonly midi: number;
    /** The target's MIDI note number. */
    readonly targetMidi: number;
    /** The target's note name with octave. */
    readonly note: string;
    /** Cents from the target: positive is sharp, negative is flat. */
    readonly cents: number;
    /** True within `IN_TUNE_CENTS` either side of the target. */
    readonly inTune: boolean;
    /** The nearest standard guitar string in guitar mode; null in chromatic mode. */
    readonly string: GuitarString | null;
}
/** Compares `hz` with the nearest standard guitar string or nearest semitone. */
export declare function tunePitch(hz: number, mode: TuningMode): TunedPitch;
