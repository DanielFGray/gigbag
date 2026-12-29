import { Schema } from "effect";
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
    /**
     * How many bars the take was played over, from the first beat after the
     * count-in: exactly these are written, silent ones as rests, and a note that
     * lands outside them is left out. Without it, the staff runs from the bar of
     * the first note to the bar of the last.
     */
    readonly barCount?: number;
    /** Beats to read on a grid of the player's choosing, by `bar` and `beat` as `TakeReading.beats` counts them. */
    readonly grids?: ReadonlyArray<BeatGridChoice>;
};
/** A grid one beat can be read on: 16ths, or a tuplet of 3, 5 or 6 over the beat. */
export declare const BeatGrid: Schema.Literals<readonly ["16ths", "beat-3", "beat-5", "beat-6"]>;
export type BeatGrid = typeof BeatGrid.Type;
export declare const BeatGridChoice: Schema.Struct<{
    readonly bar: Schema.Finite;
    readonly beat: Schema.Finite;
    readonly grid: Schema.Literals<readonly ["16ths", "beat-3", "beat-5", "beat-6"]>;
}>;
export type BeatGridChoice = typeof BeatGridChoice.Type;
/** A beat's grid as read, which can be part of 3 or 5 pulses over its bar. */
export type GridName = BeatGrid | "bar-3" | "bar-5";
export type ReadBeat = {
    readonly bar: number;
    readonly beat: number;
    /** Where the beat starts in its bar, and how long it is, in score ticks. */
    readonly start: number;
    readonly length: number;
    /** The grid it was read on. */
    readonly grid: GridName;
    /** The grids it can be read on instead, its own included. */
    readonly grids: ReadonlyArray<BeatGrid>;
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
    /** What `tex` is written from, for `writeStaff` to write it again with other content; null with `tex`. */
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
    /** Every beat of the written bars, in order. `bar` and `beat` count as `unsureBeats` does. */
    readonly beats: ReadonlyArray<ReadBeat>;
    /** How many notes landed outside the `barCount` bars and were left out. */
    readonly outside: number;
};
/** The notes of a take placed in bars: where each starts, in ticks from the first beat, and the tuplets they are written in. */
export type TakeStaff = {
    readonly starts: ReadonlyArray<number>;
    readonly bars: ReadonlyArray<Bar>;
    readonly tuplets: ReadonlyArray<Written>;
    readonly msPerTick: number;
    /** The bars to write: `count` of `bars` from index `from`. */
    readonly from: number;
    readonly count: number;
};
/**
 * The staff of a reading with a chord name above each note that has one:
 * `chords` holds a name, or null, for each of `onsetsMs` (`nameChord` in
 * charts/chord-name gives them), written as `writeStaff` writes them. Null when
 * the reading has no staff.
 */
export declare function takeTex({ staff }: TakeReading, chords: ReadonlyArray<string | null>): string | null;
/**
 * The rhythm of a take whose notes started `notesMs` after the first beat
 * after the count-in was scheduled to sound (the click engine's Note events).
 * Its delay is the one within half a slot of the expected delay that gives the
 * least-cost reading. Sounds during the count-in are not notes.
 */
export declare function readTake(notesMs: ReadonlyArray<number>, { bpm, meters, expectedDelayMs, shift, barCount, grids }: TakeOptions): TakeReading;
/** What a staff writes on the notes of a take. */
export type StaffContent = {
    /** The alphaTex before the first bar. */
    readonly header: string;
    /** Note `index` in alphaTex, without its duration; `tied` where it goes on from the value before. */
    readonly note: (index: number, tied: boolean) => string;
    /** How long note `index` was heard to sound from its start, or undefined to hold it to the next note. */
    readonly soundsMs: (index: number) => number | undefined;
    /** A chord name, or null, for each note. */
    readonly chords: ReadonlyArray<string | null>;
};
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
/**
 * alphaTex for the notes of a take. Bars before the first note are left out.
 * Each note lasts until the next one, or to the end of its bar for the last.
 * Where it stops sounding a 16th or more before that, a rest follows it from
 * the grid point nearest its end; a shorter gap is how a note is let go. A
 * chord name is written where it changes the chord sounding, the last one
 * written (`unchanged` in charts/spelling); a note with no name does not end it.
 */
export declare function writeStaff({ starts, bars, tuplets, msPerTick, from, count }: TakeStaff, { header, note, soundsMs, chords }: StaffContent): string;
export {};
