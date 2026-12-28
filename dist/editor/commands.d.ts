/**
 * The editor's first commands, over alphaTab's score model: notes, beat
 * properties, rests and bars. Each one is a labelled {@link ScoreCommand} whose
 * inverse reverses it exactly; the history in `editor` applies them. A command
 * touches only what its arguments name — the editor settles the score's derived
 * state after every application.
 */
import { model } from "@coderline/alphatab";
import { type ScoreCommand } from "./change.ts";
/** The command that puts a built note into a beat: tab and drum entry over a chosen beat. */
export declare function addNote(beat: model.Beat, note: model.Note): ScoreCommand;
/** The command that takes a note out of its beat, keeping the note for the undo. */
export declare function removeNote(note: model.Note): ScoreCommand;
/** The command that puts a note on a fret. Fret 0 is the nut. */
export declare function setFret(note: model.Note, fret: number): ScoreCommand;
/** The command that marks a note as a ghost note, or takes the mark off. */
export declare function setGhost(note: model.Note, ghost: boolean): ScoreCommand;
/** The command that sets a note's accentuation. */
export declare function setAccent(note: model.Note, accent: model.AccentuationType): ScoreCommand;
/** The command that sets a beat's dynamics; the score's finish passes them on to its notes. */
export declare function setDynamics(beat: model.Beat, dynamics: model.DynamicValue): ScoreCommand;
/** The command that sets a beat's note length. */
export declare function setDuration(beat: model.Beat, duration: model.Duration): ScoreCommand;
/**
 * The command that inserts a rest at `index` in a voice's beats, as a pick from a
 * rest palette does. The beat is a rest, not an empty beat, so the score's finish
 * draws and times it as one.
 */
export declare function insertRest(voice: model.Voice, index: number, duration: model.Duration): ScoreCommand;
/** The command that removes a beat, keeping it for the undo. */
export declare function removeBeat(beat: model.Beat): ScoreCommand;
/**
 * The command that inserts an empty bar before the bar at `index` (or after the
 * last bar, when `index` is the bar count). The bar takes the given time
 * signature, else the one the bar before it has (or 4/4 at the start), one
 * full-bar rest in its first voice, and as many voices as the staff's first bar
 * has.
 */
export declare function insertBar(score: model.Score, index: number, timeSignature?: {
    readonly numerator: number;
    readonly denominator: number;
}): ScoreCommand;
/** The command that removes the bar at `index`, keeping it and its content for the undo. */
export declare function removeBar(score: model.Score, index: number): ScoreCommand;
