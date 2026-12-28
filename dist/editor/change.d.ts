/**
 * The editor engine: commands on alphaTab's score model, with the score's own
 * undo history. It serves the notation view; the chart view keeps its own undo.
 *
 * This module holds what a command is, and the record of what one changed.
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
     * and links. An object the command creates must be new on each call.
     */
    apply(score: model.Score): void;
}
/**
 * The authored state of a score at one moment: the field values of every object
 * reachable from it. Objects are held by reference. A list, map or set counts as
 * a value of its field, so it is copied and compared by content.
 */
export type ScoreState = ReadonlyMap<object, Fields>;
/**
 * What one edit changed, both ways. An object that was in the score before and
 * after has its changed fields here. One that came or went has all of them, on
 * the side where it is in the score.
 */
export type ScoreChange = ReadonlyArray<ObjectChange>;
/** The fields of one object. `values` has one for each of the shape's keys. */
interface Fields {
    readonly shape: Shape;
    readonly values: ReadonlyArray<unknown>;
}
interface Shape {
    readonly keys: ReadonlyArray<string>;
    /** Which of the keys hold authored state. The values of the others are not compared or kept. */
    readonly authored: ReadonlyArray<number>;
}
interface ObjectChange {
    readonly target: object;
    readonly before: ReadonlyArray<FieldValue> | null;
    readonly after: ReadonlyArray<FieldValue> | null;
}
type FieldValue = readonly [key: string, value: unknown];
/** Reads the score's authored state. */
export declare function readState(score: model.Score): ScoreState;
/** What has changed in the score since `before` was read from it. Empty when nothing has. */
export declare function changeSince(before: ScoreState, score: model.Score): ScoreChange;
/** Writes one side of a change back to the objects it names. The score then needs settling. */
export declare function writeChange(change: ScoreChange, side: "before" | "after"): void;
export {};
