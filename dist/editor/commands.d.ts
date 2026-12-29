/**
 * The editor's commands over alphaTab's score model: notes, techniques, beat
 * properties, rests and bars. A command checks its target against the score it is
 * applied to, so a note or beat that an earlier edit took out is refused.
 */
import { model } from "@coderline/alphatab";
import type { ScoreCommand } from "./change.ts";
/** The command that puts a built note into a beat: tab and drum entry over a chosen beat. */
export declare function addNote(beat: model.Beat, note: model.Note): ScoreCommand;
/** The command that hits a drum piece on a beat. */
export declare function addHit(beat: model.Beat, articulation: model.InstrumentArticulation): ScoreCommand;
/**
 * The command that moves a note to a beat of the same staff and, on a stringed
 * staff, to a string there. It keeps its fret and takes the place of a note
 * already on that string, or playing the same drum piece. Its ties, slides and
 * slurs do not move with it.
 */
export declare function moveNote(note: model.Note, beat: model.Beat, string?: number): ScoreCommand;
/** The command that takes a note out of its beat. A beat left without notes is a rest. */
export declare function removeNote(note: model.Note): ScoreCommand;
/** The command that puts a note on a fret. Fret 0 is the nut. A tied note has the fret of the note it holds on. */
export declare function setFret(note: model.Note, fret: number): ScoreCommand;
/**
 * The command that puts a fret on a string of a beat, as typing a digit in tab does:
 * a new note, or the note already there on that fret. A tied note stops being tied
 * and a dead note stops being dead, as it now has a fret of its own. `string` counts
 * as alphaTab's model does: 1 is the lowest.
 */
export declare function writeFret(beat: model.Beat, string: number, fret: number): ScoreCommand;
/** The command that makes a beat a rest. */
export declare function clearNotes(beat: model.Beat): ScoreCommand;
/**
 * The command that marks a note as hammering on (or pulling off) to the next note
 * on its string, or takes the mark off. With no next note the mark does not hold.
 */
export declare function setHammerPull(note: model.Note, on: boolean): ScoreCommand;
/**
 * The command that slides a note to the next one on its string, without picking
 * it again, or takes its slide out off. With no next note the slide does not hold.
 */
export declare function setSlide(note: model.Note, on: boolean): ScoreCommand;
/** The command that bends a note up a full step, or takes its bend off. */
export declare function setBend(note: model.Note, on: boolean): ScoreCommand;
/** The command that puts a slight vibrato on a note, or takes its vibrato off. */
export declare function setVibrato(note: model.Note, on: boolean): ScoreCommand;
/** The command that palm mutes a note, or takes the mute off. */
export declare function setPalmMute(note: model.Note, on: boolean): ScoreCommand;
/** The command that makes a note a dead (muted, pitchless) note, or takes that off. */
export declare function setDead(note: model.Note, on: boolean): ScoreCommand;
/**
 * The command that ties a note to the one before it on its string, or takes the
 * tie off. A tied note takes that note's fret. With no note before, the tie does
 * not hold.
 */
export declare function setTie(note: model.Note, on: boolean): ScoreCommand;
/** The command that makes a note a natural harmonic, or takes its harmonic off. */
export declare function setHarmonic(note: model.Note, on: boolean): ScoreCommand;
/** The command that marks a note as a ghost note, or takes the mark off. */
export declare function setGhost(note: model.Note, ghost: boolean): ScoreCommand;
/** The command that sets a note's accentuation. */
export declare function setAccent(note: model.Note, accent: model.AccentuationType): ScoreCommand;
/** The command that sets a beat's dynamics, and so its notes'. */
export declare function setDynamics(beat: model.Beat, dynamics: model.DynamicValue): ScoreCommand;
/** The command that sets a beat's note length. */
export declare function setDuration(beat: model.Beat, duration: model.Duration): ScoreCommand;
/** The command that sets how many dots a beat has: 0, 1 or 2. */
export declare function setDots(beat: model.Beat, dots: 0 | 1 | 2): ScoreCommand;
/** The command that puts a beat in a tuplet (3 in the time of 2 is a triplet), or takes it out with null. */
export declare function setTuplet(beat: model.Beat, tuplet: Tuplet | null): ScoreCommand;
/** A count of notes played in the time of another. */
export interface Tuplet {
    readonly numerator: number;
    readonly denominator: number;
}
/** The content of one bar of one staff, as it was when copied. */
export interface BarCopy {
    /** The score as it was, in alphaTab's plain form; each paste reads new objects from it. */
    readonly score: unknown;
    readonly track: number;
    readonly staff: number;
    readonly bar: number;
    readonly timeSignature: {
        readonly numerator: number;
        readonly denominator: number;
    };
}
/** Takes a copy of a bar, for {@link pasteBar}. */
export declare function copyBar(bar: model.Bar): BarCopy;
/**
 * The command that inserts a bar at `index`, as {@link insertBar} does, with a
 * copied bar's time signature and, on `staff`, its beats. Other staves get a rest.
 */
export declare function pasteBar(staff: model.Staff, index: number, copy: BarCopy): ScoreCommand;
/**
 * The command that replaces the first voice of the bar at `index` of `staff`
 * with a copied bar's, as accepting a bar of a take's draft does. The bar keeps
 * its time signature, which must be the copy's, its other voices, and its
 * automations (the track's instrument and mix changes): none of the copy's come
 * with it. Chord names do. A note tied from the bar before is struck where that
 * bar no longer ends on it. The score's next bar begins on a tie only where the
 * copied score ties into its own next bar and the written bar ends on the note.
 */
export declare function writeBar(staff: model.Staff, index: number, copy: BarCopy): ScoreCommand;
/** How long a beat is: its note value, dots and tuplet. A beat is one of these. */
export type Rhythm = Pick<model.Beat, "duration" | "dots" | "tupletNumerator" | "tupletDenominator">;
/**
 * The command that inserts a rest at `index` in a voice's beats, as a pick from a
 * rest palette does. Its length is a note value, or a whole rhythm.
 */
export declare function insertRest(voice: model.Voice, index: number, length: model.Duration | Rhythm): ScoreCommand;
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
 * The command that adds a bar after the last one, as {@link insertBar} does, with
 * a rest as long as `rhythm` in the first voice of `staff`: the next beat to write
 * over when entry runs past the end of the score.
 */
export declare function appendBar(staff: model.Staff, rhythm: Rhythm): ScoreCommand;
/**
 * The command that removes the bar at `index` from every track. When that is the
 * first bar, the next one starts the song at the tempo and with the instruments
 * the removed bar led into it with.
 */
export declare function removeBar(index: number): ScoreCommand;
