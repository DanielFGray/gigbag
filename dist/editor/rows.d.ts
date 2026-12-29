/**
 * The rows entry works over: the strings of a tab staff, or the pieces of a drum
 * staff. A row is where a note can be put on a beat, so one cursor and one set of
 * edits serve both. Rows count from 1 at the top.
 */
import { model } from "@coderline/alphatab";
export type Row = 
/** `string` counts as alphaTab's model does: 1 is the lowest. */
{
    readonly _tag: "String";
    readonly name: string;
    readonly string: number;
} | {
    readonly _tag: "Piece";
    readonly name: string;
    readonly articulation: model.InstrumentArticulation;
};
/** The articulation a drum note plays: one of its track's list, or else a Guitar Pro 7 id. */
export declare function articulationOf(note: model.Note): number;
/**
 * The rows of a staff. A drum staff has the kit, and each other piece the staff
 * already plays, so that every note on it is on a row; they run down the staff.
 */
export declare function rowsOf(staff: model.Staff): ReadonlyArray<Row>;
/** Whether a note is on a row. */
export declare function isOnRow(note: model.Note, row: Row): boolean;
