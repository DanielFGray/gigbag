/**
 * Where on the neck to play a run of notes and chords: the string and fret of
 * each pitch, chosen for the whole run together as the lowest-cost path through
 * the hand positions that can play each one (Sayegh 1989, the optimum path
 * paradigm; see ATTRIBUTIONS.md). Moving the hand, stretching it and playing
 * high on the neck cost; an open string needs no hand.
 */
import { Schema } from "effect";
/** A place to play a pitch: `string` is an index into the tuning, lowest string 0. */
export declare const Position: Schema.Struct<{
    readonly string: Schema.Finite;
    readonly fret: Schema.Finite;
}>;
export type Position = typeof Position.Type;
/**
 * The positions of each entry of `run` (MIDI pitches, in playing order), one
 * per pitch that fits, lowest string first. A string plays one note at a time,
 * so where the pitches of an entry cannot all sit on the neck together, as many
 * as can are kept, lower ones first. `tuning` is the pitch of each open string,
 * lowest string first (add the capo's frets to each). An entry with no pitch
 * that fits gets no position and takes no part in the path.
 */
export declare function fingering(run: ReadonlyArray<ReadonlyArray<number>>, tuning?: ReadonlyArray<number>): ReadonlyArray<ReadonlyArray<Position>>;
