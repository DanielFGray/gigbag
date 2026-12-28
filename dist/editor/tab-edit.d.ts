import { model } from "@coderline/alphatab";
/**
 * Editing a guitar part as tab: the state is an alphaTex text and a cursor, and
 * each command turns one state into the next. The text is the only document:
 * a command reads it into alphaTab's own score model, changes that, and writes
 * it back with alphaTab's alphaTex exporter. alphaTab keeps everything it can
 * read, including the other tracks, and a text the exporter wrote reads back to
 * itself, so a command that changes nothing returns the same text.
 *
 * The cursor sits on one beat of the first voice of the track's tab staff, and
 * on one string. Strings are counted as alphaTex and tab readers count them: 1
 * is the highest-sounding string. (alphaTab's model counts from the lowest.)
 */
export interface TabCursor {
    /** The track, as an index into the score's tracks. */
    readonly track: number;
    /** The bar, from 0. */
    readonly bar: number;
    /** The beat within the bar's first voice, from 0. */
    readonly beat: number;
    /** The string: 1 is the highest-sounding. */
    readonly string: number;
}
export interface TabState {
    readonly tex: string;
    readonly cursor: TabCursor;
    /**
     * The fret typed last and when, at the cursor, so that a second digit soon
     * after joins it: 1 then 2 is fret 12. Any other command clears it.
     */
    readonly typed: {
        readonly fret: number;
        readonly atMs: number;
    } | null;
}
/** What a technique command toggles on the note under the cursor. */
export type Technique = "hammer" | "slide" | "bend" | "vibrato" | "palmMute" | "dead" | "tie" | "harmonic";
export type TabCommand = {
    readonly type: "move";
    readonly by: -1 | 1;
} | {
    readonly type: "string";
    readonly by: -1 | 1;
} | {
    readonly type: "select";
    readonly bar: number;
    readonly beat: number;
    readonly string: number;
}
/** A typed digit, at `atMs` on any clock that only moves forward. */
 | {
    readonly type: "digit";
    readonly digit: number;
    readonly atMs: number;
} | {
    readonly type: "delete";
} | {
    readonly type: "insertBeat";
} | {
    readonly type: "duration";
    readonly duration: NoteValue;
} | {
    readonly type: "shorter";
} | {
    readonly type: "longer";
} | {
    readonly type: "dot";
} | {
    readonly type: "triplet";
} | {
    readonly type: "rest";
} | {
    readonly type: "technique";
    readonly technique: Technique;
};
/** The note values the editor writes, as alphaTab's `Duration`: 4 is a quarter note. */
export type NoteValue = 1 | 2 | 4 | 8 | 16 | 32 | 64;
export declare const NOTE_VALUES: ReadonlyArray<NoteValue>;
/** Two digits typed this close together are one fret. */
export declare const JOIN_DIGITS_MS = 600;
/** The highest fret the editor writes; a two-digit fret above it starts a new fret instead. */
export declare const MAX_FRET = 30;
/** An empty guitar part in standard tuning, for a new score. */
export declare const EMPTY_TAB: string;
/** The state to start editing `tex` from. A blank text starts as an empty guitar part. */
export declare const initialState: (tex: string, track?: number) => TabState;
/**
 * True when the editor can work on `tex`: it is blank, or alphaTab reads it and the track has a stringed staff.
 * A drum or piano part, or text alphaTab cannot read, is left to be edited some other way.
 */
export declare function canEditAsTab(tex: string, track?: number): boolean;
/**
 * The state after `command`. A command that does not apply here (a technique
 * with no note under the cursor, a move past the first beat) returns the state
 * with its cursor clamped and nothing else changed.
 */
export declare function applyCommand(state: TabState, command: TabCommand): TabState;
/** What the cursor is on, for a status line and the toolbar's pressed buttons. */
export interface TabPosition {
    readonly bar: number;
    readonly beat: number;
    readonly beats: number;
    readonly string: number;
    /** The string's open note, such as "A2". */
    readonly stringName: string;
    readonly strings: number;
    readonly duration: NoteValue;
    readonly dotted: boolean;
    readonly triplet: boolean;
    readonly rest: boolean;
    /** The fret under the cursor, or null for no note on this string. */
    readonly fret: number | null;
    readonly techniques: ReadonlySet<Technique>;
}
export declare function positionOf(state: TabState): TabPosition | null;
/**
 * A bar whose beats do not add up to its time signature, with both lengths in
 * ticks (960 to a quarter note). The editor marks these and still lets them be:
 * a bar is often wrong for a while as it is written. The last bar may be
 * short, as it is the one being written, and so may a pickup bar at the start.
 */
export interface BarLength {
    readonly bar: number;
    readonly ticks: number;
    readonly expected: number;
}
export declare function barsOffLength(state: TabState): ReadonlyArray<BarLength>;
/** A quarter note in ticks. */
export declare const QUARTER_TICKS = 960;
/** The score a text holds. */
export declare const read: (tex: string) => model.Score;
/** A text as the exporter writes it, so that the first edit does not show as a change of every line. */
export declare const normalize: (tex: string) => string;
/** The track's tab staff, or null when the track has no stringed staff. */
export declare function tabStaff(doc: model.Score, track: number): model.Staff | null;
