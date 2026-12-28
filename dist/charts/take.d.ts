import { type TimeSignature } from "../click/timing.ts";
export type TakeOptions = {
    /** Quarter notes a minute, as a score's tempo counts them. */
    readonly bpm: number;
    /**
     * The meter of each bar from the first beat after the count-in; the last one
     * goes on for as long as the take does. A bar must be a whole number of
     * 16ths, or `readTake` throws.
     */
    readonly meters: readonly [TimeSignature, ...Array<TimeSignature>];
    /**
     * The click-to-recording delay expected before the notes are read, in ms:
     * measured from the count-in clicks when the microphone heard them,
     * otherwise the delay the browser reports. It decides which slot a note
     * belongs to.
     */
    readonly expectedDelayMs: number;
    /**
     * Slots (16ths) to move every note, for a take that read a slot early or
     * late as a whole. The notes move first and the grids are chosen where they
     * land, so a tuplet moved onto a beat reads as one.
     */
    readonly shift: number;
};
export type TakeReading = {
    /** A slash staff, or null when no note was played after the count-in. */
    readonly tex: string | null;
    /**
     * When each note of the staff was played, in the staff's order (a tied note
     * is not another note): its first string's time, one of the `notesMs` read.
     * `onsetPitches` (charts/onset-pitches) gives each of them its pitches.
     */
    readonly onsetsMs: ReadonlyArray<number>;
    /** What `tex` is written from, for `takeTex` to write it again with chord names; null with no staff. */
    readonly staff: TakeStaff | null;
    /** The delay the take's notes show, in ms. */
    readonly delayMs: number;
    /** Bars (0 is the phrase's first) whose notes sit between grid points: `drift` is their mean distance from their points, in slots, late positive. */
    readonly driftingBars: ReadonlyArray<{
        readonly bar: number;
        readonly drift: number;
    }>;
    /**
     * Beats whose notes fit another grid almost as well, in order: `bar` 0 is the
     * phrase's first and `beat` 0 the bar's first. The beats are quarter notes,
     * except in an odd or compound meter, where a beat group that quarters do not
     * fill is one beat.
     */
    readonly unsureBeats: ReadonlyArray<{
        readonly bar: number;
        readonly beat: number;
    }>;
};
/** The notes of a take's staff: where each starts, in ticks, and the bars and tuplets they are written in. */
export type TakeStaff = {
    readonly starts: ReadonlyArray<number>;
    readonly bars: ReadonlyArray<Bar>;
    readonly tuplets: ReadonlyArray<Written>;
};
/**
 * The staff of a reading with a chord name above each note that has one:
 * `chords` holds a name, or null, for each of `onsetsMs` (`nameChord` in
 * charts/chord-name gives them). A name is written where it changes the chord
 * sounding, the last one written (`unchanged` in charts/spelling); a note with
 * no name does not end it. Null when the reading has no staff.
 */
export declare function takeTex({ staff }: TakeReading, chords: ReadonlyArray<string | null>): string | null;
/**
 * The rhythm of a take whose notes started `notesMs` after the first beat
 * after the count-in was scheduled to sound (the click engine's Note events).
 * Its delay is the one within half a slot of the expected delay that gives the
 * least-cost reading. Sounds during the count-in are not notes.
 */
export declare function readTake(notesMs: ReadonlyArray<number>, { bpm, meters, expectedDelayMs, shift }: TakeOptions): TakeReading;
/** A bar: where it starts, in ticks from the first beat, and the lengths of its beat groups. */
export type Bar = {
    readonly start: number;
    readonly length: number;
    readonly meter: TimeSignature;
    readonly groups: ReadonlyArray<number>;
};
type Span = {
    readonly start: number;
    readonly length: number;
};
type NoteValue = {
    readonly ticks: number;
    readonly duration: 1 | 2 | 4 | 8 | 16;
    readonly dotted: boolean;
};
/** A tuplet written in the score: each of its units is `value` with alphaTex's `tu count`. */
export type Written = Span & {
    readonly count: 3 | 5 | 6;
    readonly unit: number;
    readonly value: NoteValue;
};
export {};
