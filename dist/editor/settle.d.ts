/**
 * The two kinds of state in alphaTab's score model. Authored state is what a
 * person or a file wrote: the beats of a voice, a fret, a hammer-on mark. Derived
 * state is what alphaTab works out from it in `score.finish`: indexes, previous
 * and next links, positions in ticks, slur objects.
 *
 * `score.finish` is written for a score fresh from an importer. On an edited score
 * it leaves the links it no longer finds and keeps values it only fills in once,
 * so `settle` clears the derived state first.
 */
import { model, type Settings } from "@coderline/alphatab";
/**
 * The derived fields of each model class, which the history does not record. The
 * underscored ones are alphaTab's private caches. A field missing here is recorded
 * as if it were authored: the history then holds more than it needs, and is still exact.
 */
export declare const DERIVED_FIELDS: ReadonlyMap<object, ReadonlySet<string>>;
/**
 * Derives the score's state again from what is authored. An object needs only to be
 * in its parent's list: its index, its parent and its links follow from there.
 */
export declare function settle(score: model.Score, settings: Settings): void;
/**
 * Leaves each fermata on one beat only, for `score.finish` to place again from
 * where that beat then is. alphaTab keeps a fermata on its beat and also on the
 * bar, by tick, and `finish` gives the bar's fermata to every later beat on that
 * tick, in other voices and tracks too. Those beats hold a copy, not a fermata of
 * their own: the first beat that holds it, in the order `finish` goes, is the one
 * that carries it. `settle` does this; do it before an edit too, so that the
 * fermata goes where the edit takes its beat, and goes out with it.
 */
export declare function liftFermatas(score: model.Score): void;
/** Whether a voice is part of the score as it stands, and not taken out or from another score. */
export declare function holdsVoice(score: model.Score, voice: model.Voice): boolean;
/** Whether a beat is part of the score as it stands. */
export declare function holdsBeat(score: model.Score, beat: model.Beat): boolean;
/** Whether a note is part of the score as it stands. */
export declare function holdsNote(score: model.Score, note: model.Note): boolean;
/**
 * Whether a note is in a beat of any score, this one or another. A note an edit
 * took out is in none, so it can go in again.
 */
export declare function isPlaced(note: model.Note): boolean;
