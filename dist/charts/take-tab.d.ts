/**
 * A take as tab in alphaTex (docs/design/take-rhythm.md, "Tab"): the rhythm
 * `readTake` read, the pitches `onsetPitches` heard, a string and fret for each
 * (`fingering`), and the name of each chord (`nameChord`).
 */
import { Schema } from "effect";
import { Position } from "./fingering.ts";
import type { OnsetPitches } from "./onset-pitches.ts";
import { type TakeReading } from "./take.ts";
export type TakeTab = {
    /** A tab staff, or null when the take has no note. */
    readonly tex: string | null;
    /** Heard pitches that no string of the tuning can play beside the others: `onset` indexes `onsetsMs`. */
    readonly leftOut: ReadonlyArray<{
        readonly onset: number;
        readonly pitch: number;
    }>;
    /** The strings and frets of each onset, as written. */
    readonly shapes: ReadonlyArray<ReadonlyArray<Position>>;
    /** The chord name of each onset, or null. */
    readonly chords: ReadonlyArray<string | null>;
};
/** What a person corrected on one note of a take. */
export declare const TakeFix: Schema.Struct<{
    /** Its strings and frets, in place of what was heard; empty for a dead note. */
    readonly shape: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly string: Schema.Finite;
        readonly fret: Schema.Finite;
    }>>>;
    /** Its chord name, or null for none. */
    readonly chord: Schema.optionalKey<Schema.NullOr<Schema.String>>;
}>;
export type TakeFix = typeof TakeFix.Type;
/**
 * Writes a reading as tab. `heard` is `onsetPitches` of the reading's
 * `onsetsMs`, and `tuning` the pitch of each open string of the track, lowest
 * string first. A note with no playable pitch is written as a dead note.
 * `fixes` are a person's corrections, keyed by the note's time in `onsetsMs`.
 */
export declare function takeTab({ staff, onsetsMs }: TakeReading, heard: ReadonlyArray<OnsetPitches | null>, tuning?: ReadonlyArray<number>, fixes?: ReadonlyMap<number, TakeFix>): TakeTab;
