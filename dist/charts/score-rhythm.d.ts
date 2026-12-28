import type { ScoreOnset } from "./score-onsets.ts";
/**
 * Where in its beat an onset falls: the beat's counting syllables. A simple
 * meter's beat counts "1 e & a"; a compound meter's dotted beat counts
 * "1 trip let", so its second and third eighths read as triplet positions.
 */
export type PlaceInBeat = "on the beat" | "16th e" | "offbeat 8th" | "16th a" | "triplet 2nd" | "triplet 3rd" | "other tuplet";
/** What the written score puts around an onset: the context that changes how its figure must be counted. */
export type RhythmTag = "after a rest" | "after a tie" | "after a long note" | "syncopated" | "first note of a run";
/**
 * The shape of the figure an onset sits in: its written gap before, set
 * against its gap after. "long-short" is a dotted figure's ratio, "triplet
 * feel" an uneven ratio on the beat's triplet grid.
 */
export type RhythmCell = "long-short" | "short-long" | "even" | "triplet feel";
/** The rhythm figure labels of one onset. `cell` is null at the ends of the run and on a grace note, where the gap it would measure is missing or an ornament's squeeze. */
export type RhythmLabel = {
    readonly place: PlaceInBeat;
    readonly tags: ReadonlyArray<RhythmTag>;
    readonly cell: RhythmCell | null;
};
/**
 * Labels each onset of a run of onsets, in play order: `labels[i]` labels
 * `onsets[i]`. The run is the array it is given — a practice run's onsets, or
 * a whole piece's — and its edges bound the labels: an onset at an end has no
 * neighbour onset to measure its cell against, "the next beat empty" is
 * judged on the array, and the first onset is the first note of the run.
 */
export declare function rhythmLabels(onsets: ReadonlyArray<ScoreOnset>): ReadonlyArray<RhythmLabel>;
/** The master bar index the onset's attack is written in, in the frame the labels read. */
export declare const barIndexOf: (onset: ScoreOnset) => number;
