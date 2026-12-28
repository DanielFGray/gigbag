import { type TimeSignature } from "../click/timing.ts";
/**
 * Reading a take's rhythm (docs/adr/0013): the notes of a recording played to
 * the click become a slash staff in alphaTex, in bars of the meters given.
 * Each quarter-note beat chooses a grid of 4 (sixteenths), 3 (triplet
 * eighths), 5 (quintuplet sixteenths) or 6 (sextuplet sixteenths) before its
 * notes are snapped; a bar whose onsets all fall on 5 or 3 even pulses gets
 * that tuplet across the bar, when a standard value can write it. A beat a
 * bar line cuts stays on the 16th grid, because a tuplet value cannot cross a
 * bar line. The grids are counted from the first beat after the click's
 * count-in.
 */
/** The grids a beat can choose: notes per quarter note. */
export type BeatSubdivision = 3 | 4 | 5 | 6;
/** A note or chord onset in a take. */
export type TakeNote = {
    /** Ms after the first beat after the count-in was scheduled to sound. */
    readonly atMs: number;
    /**
     * How strongly the onset sounded, relative to the take's other notes. The
     * grid choice weights its points by this, so a note is judged against the
     * take's typical note; when omitted every note weighs 1.
     */
    readonly strength?: number;
};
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
    /** Slots to move every note, for a take that read a slot early or late as a whole. */
    readonly shift: number;
};
export type TakeReading = {
    /** A slash staff, or null when no note was played after the count-in. */
    readonly tex: string | null;
    /** The delay the take's notes show, in ms. */
    readonly delayMs: number;
    /** Bars (0 is the phrase's first) whose notes sit between slots: `drift` is their mean distance from their slots, in slots, late positive. */
    readonly driftingBars: ReadonlyArray<{
        readonly bar: number;
        readonly drift: number;
    }>;
    /** Beats whose grid choice was unsure, for the review panel; bar 0 is the phrase's first. */
    readonly unsureBeats: ReadonlyArray<{
        readonly bar: number;
        readonly beat: number;
        readonly subdivision: BeatSubdivision;
    }>;
};
/**
 * The rhythm of a take whose notes started `notesMs` (or `TakeNote.atMs`)
 * after the first beat after the count-in was scheduled to sound (the click
 * engine's Note events). Its delay is the notes' common offset from the grid
 * (their circular mean when they sit on a 16th grid, else the expected delay,
 * then refined by their grid), placed nearest the expected delay.
 * Sounds during the count-in are not notes.
 */
export declare function readTake(notesInput: ReadonlyArray<number | TakeNote>, { bpm, meters, expectedDelayMs, shift }: TakeOptions): TakeReading;
