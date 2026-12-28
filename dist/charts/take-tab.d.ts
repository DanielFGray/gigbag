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
};
/**
 * Writes a reading as tab. `heard` is `onsetPitches` of the reading's
 * `onsetsMs`, and `tuning` the pitch of each open string of the track, lowest
 * string first. A note with no playable pitch is written as a dead note.
 */
export declare function takeTab({ staff, onsetsMs }: TakeReading, heard: ReadonlyArray<OnsetPitches | null>, tuning?: ReadonlyArray<number>): TakeTab;
