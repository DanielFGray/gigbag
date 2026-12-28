/** A place to play a pitch: `string` is an index into the tuning, lowest string 0. */
export type Position = {
    readonly string: number;
    readonly fret: number;
};
/**
 * The positions of each entry of `run` (MIDI pitches, in playing order), one
 * per pitch that fits, lowest string first. A string plays one note at a time,
 * so where the pitches of an entry cannot all sit on the neck together, as many
 * as can are kept, lower ones first. `tuning` is the pitch of each open string,
 * lowest string first (add the capo's frets to each). An entry with no pitch
 * that fits gets no position and takes no part in the path.
 */
export declare function fingering(run: ReadonlyArray<ReadonlyArray<number>>, tuning?: ReadonlyArray<number>): ReadonlyArray<ReadonlyArray<Position>>;
