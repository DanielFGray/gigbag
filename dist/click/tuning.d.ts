/** `guitar` tunes to the nearest string of standard tuning, `chromatic` to the nearest semitone. */
export type TuningMode = "guitar" | "chromatic";
export interface GuitarString {
    readonly midi: number;
    /** What the player calls it, such as `6th string`. */
    readonly label: string;
}
/** The strings of standard guitar tuning, lowest first. */
export declare const GUITAR_STRINGS: ReadonlyArray<GuitarString>;
/** The nearest note's name, in sharps, with its octave: MIDI 60 is C4, 69 is A4. */
export declare const noteName: (midi: number) => string;
/** How close to the target counts as in tune, in cents either side. */
export declare const IN_TUNE_CENTS = 5;
/** A signed cents reading with its unit: `+12 cents`, `−4 cents`, `±0 cents`. */
export declare const signedCents: (cents: number) => string;
/** A pitch compared with the note `mode` tunes it to. */
export interface TunedPitch {
    readonly targetMidi: number;
    /** Cents from the target: positive is sharp, negative is flat. */
    readonly cents: number;
    /** What the player should do; "in tune" within `IN_TUNE_CENTS` of the target. */
    readonly status: "in tune" | "tune up" | "tune down";
}
/** Compares a fractional MIDI pitch with the nearest guitar string or semitone. */
export declare function tunePitch(midi: number, mode: TuningMode): TunedPitch;
