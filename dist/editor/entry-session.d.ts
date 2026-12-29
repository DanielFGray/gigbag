/**
 * Note entry on the editor engine: a cursor over one tab or drum staff of a score,
 * and what each key or pad button does there. Every change is an engine command,
 * so the engine's history is the only undo (docs/design/score-editor.md).
 *
 * The cursor sits on one beat of the first voice of the staff, and on one row: a
 * string, or a drum piece (`rows.ts`). Row 1 is the top one.
 */
import { model } from "@coderline/alphatab";
import { type BarCopy } from "./commands.ts";
import { type Row } from "./rows.ts";
import { type Technique } from "./tab-techniques.ts";
export interface EntryCursor {
    /** The track, as an index into the score's tracks. */
    readonly track: number;
    /** The bar, from 0. */
    readonly bar: number;
    /** The beat within the bar's first voice, from 0. */
    readonly beat: number;
    /** The row: 1 is the top one, the highest-sounding string or the highest drum piece. */
    readonly row: number;
}
/** A beat of the staff and a row on it. */
export type Slot = Pick<EntryCursor, "bar" | "beat" | "row">;
/** Everything a key or button does in the editor. */
export type EntryAction = {
    readonly type: "move";
    readonly by: -1 | 1;
} | {
    readonly type: "row";
    readonly by: -1 | 1;
} | ({
    readonly type: "select";
} & Slot)
/** A typed digit, at `atMs` on any clock that only moves forward. */
 | {
    readonly type: "digit";
    readonly digit: number;
    readonly atMs: number;
}
/** A fret picked from a pad, on the cursor's string. */
 | {
    readonly type: "fret";
    readonly fret: number;
}
/** A drum piece picked from a pad: the hit goes on the cursor's beat, or comes off it. */
 | {
    readonly type: "hit";
    readonly row: number;
}
/** Moves the note under the cursor to another beat or string. */
 | {
    readonly type: "moveNote";
    readonly to: Slot;
} | {
    readonly type: "dynamics";
    readonly dynamics: model.DynamicValue;
} | {
    readonly type: "insertBar";
} | {
    readonly type: "deleteBar";
} | {
    readonly type: "copyBar";
} | {
    readonly type: "pasteBar";
}
/** Writes a copied bar over the bar at `bar`, as accepting a bar of a take does. */
 | {
    readonly type: "writeBar";
    readonly bar: number;
    readonly copy: BarCopy;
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
/** What the cursor is on, for a status line and a pad's pressed buttons. */
export interface EntryPosition {
    readonly bar: number;
    readonly beat: number;
    readonly beats: number;
    readonly row: number;
    /** The string's open note, such as "A2", or the drum piece. */
    readonly rowName: string;
    /** The rows that have a note on this beat. */
    readonly filled: ReadonlySet<number>;
    readonly duration: NoteValue;
    readonly dotted: boolean;
    readonly triplet: boolean;
    readonly rest: boolean;
    /** The fret under the cursor, or null for no note on this string. */
    readonly fret: number | null;
    readonly dynamics: model.DynamicValue;
    readonly techniques: ReadonlySet<Technique>;
    /** Whether a bar has been copied. */
    readonly canPaste: boolean;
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
 * One editing session over one staff of a score: a cursor and the engine's
 * history. {@link EntrySession.apply} takes what a key or button does. The score
 * is changed in place. The constructor throws for a track with no tab or drum
 * staff ({@link entryStaff}).
 */
export declare class EntrySession {
    private readonly editor;
    private readonly staff;
    /** The strings or drum pieces of the staff, the top one first. */
    readonly rows: ReadonlyArray<Row>;
    private readonly steps;
    private at;
    private copied;
    /**
     * The fret typed last and when, at the cursor, so that a second digit soon
     * after joins it: 1 then 2 is fret 12. `node` is the edit it made, if any.
     * Any other action clears it.
     */
    private typed;
    constructor(score: model.Score, track?: number);
    /** Whether the staff is a drum staff, whose rows are pieces and not strings. */
    get drums(): boolean;
    /** The score being edited; the same object for the whole session. */
    get score(): model.Score;
    get cursor(): EntryCursor;
    /** The score as alphaTex. */
    tex(): string;
    /**
     * Does what a key or button does. True when the score changed; false for a cursor move, and for an action that
     * does not apply where the cursor is (a technique with no note, undo with nothing to undo).
     */
    apply(action: EntryAction): boolean;
    /** Whether there is a note at a slot. */
    hasNote({ bar, beat, row }: Slot): boolean;
    /** What the cursor is on. */
    position(): EntryPosition;
    /** The bars of the edited staff whose length is off. */
    barsOffLength(): ReadonlyArray<BarLength>;
    /** The note of a beat on the cursor's row, and what is around it. */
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
/** The score a text holds; a blank text is an empty guitar part. */
export declare const read: (tex: string) => model.Score;
/** The staff of a track that entry works on: its tab staff, else its drum staff, else null. */
export declare function entryStaff(doc: model.Score, track: number): model.Staff | null;
/** The track's tab staff, or null when the track has no stringed staff. */
export declare function tabStaff(doc: model.Score, track: number): model.Staff | null;
