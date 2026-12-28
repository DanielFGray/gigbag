/**
 * The editor engine: commands on alphaTab's score model, with the score's own
 * undo history. It serves the notation view; the chart view keeps its own undo.
 *
 * This module holds what a command is, and the record of what each one changed.
 * `settle` derives the state alphaTab works out from an edit, `editor` holds the
 * branching history, and `commands` ships the first commands.
 */
import type { model } from "@coderline/alphatab";
/** One edit to the score. It is a value: the same command can be done again. */
export interface ScoreCommand {
    /** The change in words the undo list shows. */
    readonly label: string;
    /**
     * Makes the change on the score, in place. It needs no inverse, because the
     * editor records what changed, and it may throw at any point, because the
     * editor then puts the score back. An object the command adds goes in its
     * parent's list (`voice.beats`, `beat.notes`); the editor then sets its index
     * and links. An object the command creates must be new on each call. Bytes (a
     * backing track's audio) are one value: the command puts a new array in the
     * field, as a write into the array is not seen and so not undone.
     */
    apply(score: model.Score): void;
}
/**
 * What one edit changed, both ways. An object that was in the score before and
 * after has its changed fields here. One that came or went has all of them, on
 * the side where it is in the score. Objects are held by reference. A list, map
 * or set counts as a value of its field, so it is kept as a copy.
 */
export type ScoreChange = ReadonlyArray<ObjectChange>;
interface ObjectChange {
    readonly target: object;
    readonly before: ReadonlyArray<FieldValue> | null;
    readonly after: ReadonlyArray<FieldValue> | null;
}
type FieldValue = readonly [key: string, value: unknown];
/**
 * The authored state of a score, kept up with it: the field values of every object
 * the score reaches. {@link ScoreRecord.take} compares the score with what is kept
 * and copies only what differs, so an edit of one note copies one note's fields
 * however long the score is. The comparison still reads every field of the score
 * once, so its time grows with the score (docs/design/score-editor.md, Cost).
 */
export declare class ScoreRecord {
    private readonly score;
    private readonly known;
    private reading;
    constructor(score: model.Score);
    /** What has changed in the score since this was last called. Empty when nothing has. */
    take(): ScoreChange;
    /**
     * Brings the record up to date after one side of a change was written back and
     * the score settled. It reads only the objects the change names, where `take`
     * reads the whole score: an undo gives the score an earlier state, in which no
     * other object differs.
     */
    follow(change: ScoreChange, side: "before" | "after"): void;
}
/** Writes one side of a change back to the objects it names. The score then needs settling. */
export declare function writeChange(change: ScoreChange, side: "before" | "after"): void;
export {};
