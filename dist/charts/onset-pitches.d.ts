import type { PitchNote } from "./pitch-notes.ts";
/**
 * What was played at each onset of a take with no written pitches to compare
 * against (docs/design/take-rhythm.md, "Pitches"): basic-pitch's notes at the onset,
 * less its overtone false notes. Grading against a score is `gradePitch`.
 */
export interface OnsetPitches {
    /** MIDI keys, low to high; never empty. */
    readonly pitches: ReadonlyArray<number>;
    /** One note, two (a power chord or double stop), or three or more. */
    readonly shape: "single" | "two-note" | "chord";
    /** How long after the onset the last of the pitches stops sounding, in ms: the note's end, for rests. */
    readonly soundsMs: number;
}
export interface OnsetPitchesOptions {
    /** Whether the instrument plays one note at a time (bass, voice): each onset then keeps its loudest note. */
    readonly singleLine: boolean;
}
/**
 * The pitches of each onset, or null where no note was heard. `onsetsMs` (in
 * time order) and `notes` must be on the same clock: `transcribeTake` removes
 * the measured latency from its notes, so remove it from the onsets too.
 */
export declare function onsetPitches(onsetsMs: ReadonlyArray<number>, notes: ReadonlyArray<PitchNote>, { singleLine }: OnsetPitchesOptions): ReadonlyArray<OnsetPitches | null>;
/** Filter the pitches of notes that already belong to one attack. */
export declare function filteredPitches(notes: ReadonlyArray<PitchNote>, singleLine: boolean): ReadonlyArray<number>;
