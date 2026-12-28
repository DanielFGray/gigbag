/**
 * The editor's first commands, over alphaTab's score model: notes, beat
 * properties, rests and bars. A command checks its target against the score it is
 * applied to, so a note or beat that an earlier edit took out is refused.
 */
import { model } from "@coderline/alphatab";
import type { ScoreCommand } from "./change.ts";
/** The command that puts a built note into a beat: tab and drum entry over a chosen beat. */
export declare function addNote(beat: model.Beat, note: model.Note): ScoreCommand;
/** The command that takes a note out of its beat. A beat left without notes is a rest. */
export declare function removeNote(note: model.Note): ScoreCommand;
/** The command that puts a note on a fret. Fret 0 is the nut. A tied note has the fret of the note it holds on. */
export declare function setFret(note: model.Note, fret: number): ScoreCommand;
/** The command that marks a note as a ghost note, or takes the mark off. */
export declare function setGhost(note: model.Note, ghost: boolean): ScoreCommand;
/** The command that sets a note's accentuation. */
export declare function setAccent(note: model.Note, accent: model.AccentuationType): ScoreCommand;
/** The command that sets a beat's dynamics, and so its notes'. */
export declare function setDynamics(beat: model.Beat, dynamics: model.DynamicValue): ScoreCommand;
/** The command that sets a beat's note length. */
export declare function setDuration(beat: model.Beat, duration: model.Duration): ScoreCommand;
/** The command that inserts a rest at `index` in a voice's beats, as a pick from a rest palette does. */
export declare function insertRest(voice: model.Voice, index: number, duration: model.Duration): ScoreCommand;
/**
 * The command that removes a beat. A voice always has a beat, as alphaTab needs
 * one, so taking the only one out leaves the voice as a new bar has it.
 */
export declare function removeBeat(beat: model.Beat): ScoreCommand;
/**
 * The command that inserts an empty bar before the bar at `index`, or after the
 * last bar when `index` is the bar count. The bar takes its time signature (unless
 * one is given), triplet feel, clef and key from the bar before it, or from the bar
 * after it at the start of the song. It gets a full-bar rest in the first voice,
 * and as many voices as that bar has. A bar inserted at the start takes over the
 * song's starting tempo and instruments.
 */
export declare function insertBar(index: number, timeSignature?: {
    readonly numerator: number;
    readonly denominator: number;
}): ScoreCommand;
/**
 * The command that removes the bar at `index` from every track. When that is the
 * first bar, the next one starts the song at the tempo and with the instruments
 * the removed bar led into it with.
 */
export declare function removeBar(index: number): ScoreCommand;
