/**
 * Tab entry on the editor engine: a cursor over one stringed track of a score,
 * and what each key does there. Every change is an engine command, so the
 * engine's history is the only undo (docs/design/score-editor.md). The score
 * comes from alphaTex and is written back as alphaTex.
 *
 * The cursor sits on one beat of the first voice of the track's tab staff, and
 * on one string. Strings are counted as alphaTex and tab readers count them: 1
 * is the highest-sounding string. (alphaTab's model counts from the lowest.)
 */
import { model } from "@coderline/alphatab";
import { type Technique } from "./tab-techniques.ts";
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
/** Everything a key or button does in the editor. */
export type TabAction = {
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
} | {
    readonly type: "undo";
} | {
    readonly type: "redo";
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
/**
 * True when the editor can work on `tex`: it is blank, or alphaTab reads it and the track has a stringed staff.
 * A drum or piano part, or text alphaTab cannot read, is left to be edited some other way.
 */
export declare function canEditAsTab(tex: string, track?: number): boolean;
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
/**
 * One tab editing session over an alphaTex text: a score, a cursor and the
 * engine's history. {@link TabSession.apply} takes what a key or button does.
 * A blank text starts as an empty guitar part; the constructor throws for a text
 * {@link canEditAsTab} refuses.
 */
export declare class TabSession {
    private readonly editor;
    private readonly staff;
    private readonly steps;
    private at;
    /**
     * The fret typed last and when, at the cursor, so that a second digit soon
     * after joins it: 1 then 2 is fret 12. `node` is the edit it made, if any.
     * Any other action clears it.
     */
    private typed;
    constructor(tex: string, track?: number);
    /** The score being edited; the same object for the whole session. */
    get score(): model.Score;
    get cursor(): TabCursor;
    /** The score as alphaTex. */
    tex(): string;
    /**
     * Does what a key or button does. True when the score changed; false for a cursor move, and for an action that
     * does not apply where the cursor is (a technique with no note, undo with nothing to undo).
     */
    apply(action: TabAction): boolean;
    /** What the cursor is on. */
    position(): TabPosition;
    /** The bars of the edited staff whose length is off. */
    barsOffLength(): ReadonlyArray<BarLength>;
    private under;
    private clamp;
    /** Does one command, and leaves the cursor at `after`, kept inside the score the command made. */
    private edit;
    private undo;
    private redo;
    private typeDigit;
    /**
     * Delete takes the note under the cursor. On a beat with no note on that
     * string, it takes the beat, unless the beat is the bar's only one: an empty
     * bar is then removed, the last bar excepted.
     */
    private remove;
    private moveBack;
    /**
     * Moves to the next beat. At a bar's last beat, a bar with room left gets a new
     * rest of the same length, so writing on runs straight on; a full bar moves
     * to the next bar, and the last bar gets a new one. A beat that is still an
     * empty rest makes nothing new: holding the key does not fill the score.
     */
    private moveOn;
}
/** A quarter note in ticks. */
export declare const QUARTER_TICKS = 960;
/** The score a text holds. */
export declare const read: (tex: string) => model.Score;
/**
 * A text as the exporter writes it once read back. The exporter writes some things only when they change from the
 * beat before, such as the first beat's dynamics, so what it writes for an edited score can read back to a text
 * that differs a little. Writing it a second time gives the text that reads back to itself.
 */
export declare const normalize: (tex: string) => string;
/** The track's tab staff, or null when the track has no stringed staff. */
export declare function tabStaff(doc: model.Score, track: number): model.Staff | null;
