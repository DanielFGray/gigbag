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
/**
 * The rhythm of a take whose notes started `notesMs` after the first beat
 * after the count-in was scheduled to sound (the click engine's Note events).
 * Its delay is the one within half a slot of the expected delay that gives the
 * least-cost reading. Sounds during the count-in are not notes.
 */
export declare function readTake(notesMs: ReadonlyArray<number>, { bpm, meters, expectedDelayMs, shift }: TakeOptions): TakeReading;
