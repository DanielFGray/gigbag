import type { ChartLine } from "./lyrics.ts";
import type { PitchNote } from "./pitch-notes.ts";
import { type Spelling } from "./spelling.ts";
/** One chord the player has to change to. */
export interface ChordChange {
    /** The chord as the chart shows it. */
    readonly chord: string;
    readonly spelling: Spelling;
    /** Where the chord is written, in the chart's anchor text (see doc.ts). */
    readonly start: number;
    readonly end: number;
}
export interface ChordPractice {
    /** The chords in playing order; a chord written again before another is one change. */
    readonly changes: ReadonlyArray<ChordChange>;
    /**
     * The click beat each change is due on, counted from the chart's first bar;
     * null when a line with chords or words writes no bar lines, so the chart
     * does not say when its chords fall.
     */
    readonly beats: ReadonlyArray<number> | null;
}
/** A change heard against the click. */
export interface TimedChord {
    readonly atMs: number;
    /** `atMs` minus the time the change was due: negative is early. */
    readonly offsetMs: number;
}
/**
 * The click a chart asks for: its `{tempo}` as clicks a minute, or null, and
 * the clicks in a bar of its `{time}`, 4/4 when it writes none.
 */
export declare function chartClick(source: string): {
    readonly bpm: number | null;
    readonly beatsPerBar: number;
};
/**
 * The chord changes of a drawn chart (`renderLyrics`, so in the key shown).
 * A bar's chords share it evenly; in a bar with beat slashes, each chord or
 * slash is one beat. N.C. and names that spell no chord ask for nothing.
 *
 * Throws a RangeError for a chart too long to practise once its repeats
 * (`x2`) are played out, so guard the call on a chart a person pasted.
 */
export declare function chordPractice(lines: ReadonlyArray<ChartLine>, beatsPerBar: number): ChordPractice;
/**
 * Practice at the player's own pace: when each change was heard, in the notes'
 * time, or null for a chord missed or played wrong. The changes are matched in
 * chart order, as many as can be, each at the earliest place that allows it.
 * `notes` are what basic-pitch heard (`transcribeAudio`).
 */
export declare function followChords(changes: ReadonlyArray<ChordChange>, notes: ReadonlyArray<PitchNote>): ReadonlyArray<number | null>;
/**
 * Rehearsal along a click: when each change was heard and how far from its
 * beat, or null for a chord missed or played wrong. A change is looked for
 * within four beats of its own, between the beats of the changes either side.
 * As many are matched in chart order as can be, with the least total timing
 * error. `beats` are `chordPractice`'s, `bpm` the click's, and `notes` are on
 * the click's clock (`transcribeTake`), where 0 is the chart's first beat.
 */
export declare function timeChords(changes: ReadonlyArray<ChordChange>, beats: ReadonlyArray<number>, notes: ReadonlyArray<PitchNote>, bpm: number): ReadonlyArray<TimedChord | null>;
