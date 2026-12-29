/** Suffixes and how far each is from a plain triad. On a tie the earlier one wins. */
export declare const QUALITIES: ReadonlyArray<readonly [suffix: string, cost: number]>;
/**
 * The name of the chord that `pitches` (MIDI keys, in any order) make, or null
 * when there are fewer than three notes or no name holds them.
 */
export declare function nameChord(pitches: ReadonlyArray<number>): string | null;
