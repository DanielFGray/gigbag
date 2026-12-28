import type { PitchNote } from "./pitch-notes.ts";
import type { Alignment, PlayedNote } from "./score-align.ts";
import type { ScoreOnset } from "./score-onsets.ts";
/**
 * Pitch grading for a take (docs/design/score-practice.md, "Pitch"): basic-pitch
 * transcribes the finished take, the expected pitches drop its overtone false
 * notes, and each aligned written onset gets what was heard against what was
 * written.
 */
export interface OnsetPitch {
    /** Right when every written pitch sounded and nothing else did. For a chord, `sounded` says which notes did. */
    readonly verdict: "right" | "wrong";
    /** Written pitches that sounded, low to high. */
    readonly sounded: ReadonlyArray<number>;
    /** Written pitches that did not sound, low to high. */
    readonly missing: ReadonlyArray<number>;
    /** Heard pitches that were not written, after overtone false notes are dropped. */
    readonly extra: ReadonlyArray<number>;
    /** How far the sounded notes are from their targets, in cents (positive is sharp); null when none sounded. */
    readonly cents: number | null;
    /** Peak-to-peak width of the detrended pitch contour, in cents; null for a note with no contour. */
    readonly vibratoCents: number | null;
    /** For a written bend or slide, whether its target pitch was reached; null for other notes. */
    readonly targetReached: boolean | null;
}
/** What a pair whose heard pitch disagrees with its written pitch costs in the alignment, in ms of offset change. */
export declare const PITCH_MISMATCH_COST_MS = 120;
/** Drops basic-pitch's overtone false notes: heard pitches an overtone above a written pitch and not written themselves. */
export declare const dropOvertones: (heard: ReadonlyArray<number>, expected: ReadonlyArray<number>) => ReadonlyArray<number>;
/**
 * The extra cost, in ms, of pairing heard pitches with a group of written
 * onsets: 0 when no pitch was heard or they agree, and `PITCH_MISMATCH_COST_MS`
 * times the disagreeing share of the pitches when they do not.
 */
export declare function pitchMatchCost(heard: ReadonlyArray<number> | undefined, onsets: ReadonlyArray<ScoreOnset>): number;
/**
 * Ties transcribed notes to played note times: each transcribed note belongs
 * to the played note it starts nearest, within `NOTE_WINDOW_MS`, so a chord's
 * notes or a low note's overtones join the one played note. `notes` and
 * `playedMs` must be on the same clock.
 */
export declare function attachPitches(playedMs: ReadonlyArray<number>, notes: ReadonlyArray<PitchNote>): ReadonlyArray<PlayedNote>;
/**
 * Grades each aligned onset of a take from its transcribed notes. `notes` are
 * on the same clock as the alignment's `playedMs` (after latency).
 * Unplayed onsets grade null.
 */
export declare function gradePitch(alignment: Pick<Alignment, "onsets">, notes: ReadonlyArray<PitchNote>): ReadonlyArray<OnsetPitch | null>;
