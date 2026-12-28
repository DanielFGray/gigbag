import type { PitchNote } from "./pitch-notes.ts";
import type { Alignment, PlayedNote } from "./score-align.ts";
import { type ScoreOnset } from "./score-onsets.ts";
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
    /**
     * For a written bend or slide, whether its target pitch was reached; null for
     * other notes. A legato slide is reported by the onset it starts from, and a
     * chain of them only when every note of it was reached.
     */
    readonly targetReached: boolean | null;
}
/** Overtone false notes basic-pitch reports above a low note, in semitones: the 2nd to the 8th harmonic. */
export declare const OVERTONE_SEMITONES: ReadonlyArray<number>;
/** A note that still sounds this long after an onset sounds through it, rather than ends at it. */
export declare const SOUNDS_THROUGH_MS = 40;
/** What a pair whose heard pitch disagrees with its written pitch costs in the alignment, in ms of offset change. */
export declare const PITCH_MISMATCH_COST_MS = 120;
/** Drops basic-pitch's overtone false notes: heard pitches an overtone above a written pitch and not written themselves. */
export declare const dropOvertones: (heard: ReadonlyArray<number>, expected: ReadonlyArray<number>) => ReadonlyArray<number>;
/**
 * The extra cost, in ms, of pairing heard pitches with a group of written
 * onsets: 0 when no pitch was heard or they agree, and `PITCH_MISMATCH_COST_MS`
 * times the disagreeing share of the pitches when they do not. What the group
 * may sound like is prepared once here for the returned matcher.
 */
export declare function pitchMatcher(onsets: ReadonlyArray<ScoreOnset>): (heard: ReadonlyArray<number> | undefined) => number;
/**
 * Ties each transcribed note to the played note it starts nearest, within
 * `NOTE_WINDOW_MS`, so a chord's notes or a low note's overtones join the one
 * played note. `notes` and `playedMs` must be on the same clock. This is the
 * one owner of that assignment for alignment, grading and `onsetPitches`.
 */
export declare function notesByPlayed(playedMs: ReadonlyArray<number>, notes: ReadonlyArray<PitchNote>): Array<Array<PitchNote>>;
/** Attaches the pitches heard at each played note, for `alignTake`'s pitch evidence. */
export declare function attachPitches(playedMs: ReadonlyArray<number>, notes: ReadonlyArray<PitchNote>): ReadonlyArray<PlayedNote>;
/**
 * Grades each aligned onset of a take from its transcribed notes. `notes` are
 * on the same clock as the alignment's `playedMs` (after latency). Onsets that
 * share a played note (a grace note and its beat) are heard together, so a
 * pitch written in one is not an extra note for another.
 *
 * A legato onset that was "not heard" made no attack for the listener, but
 * basic-pitch may still hear its pitch: it is graded from the notes around
 * where it was due on the student's own pulse. When none is found there it
 * grades null, as silence does not show a wrong pitch. A missed onset grades
 * null.
 */
export declare function gradePitch(alignment: Pick<Alignment, "onsets" | "extra">, notes: ReadonlyArray<PitchNote>): ReadonlyArray<OnsetPitch | null>;
