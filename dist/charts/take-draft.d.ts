/**
 * A recorded take as a draft of the bars it was played over: the take read
 * against the score's meters and tempo (`readTake`), its pitches, and a tab of
 * it as an alphaTab score, with where each of its notes is in the audio and in
 * the draft. The review panel of the notation editor shows it, and reads the
 * take again with each correction (docs/design/take-rhythm.md, "Review").
 */
import { Schema } from "effect";
import { type model } from "@coderline/alphatab";
import type { RecordedTake } from "../click/recording.ts";
import type { Position } from "./fingering.ts";
import type { PitchNote } from "./pitch-notes.ts";
import { type BarSpan } from "./score-bars.ts";
import { type TakeReading } from "./take.ts";
/** What a person corrected in the reading of a take. */
export declare const TakeAdjustments: Schema.Struct<{
    /** 16ths to move the whole take. */
    readonly shift: Schema.Finite;
    readonly grids: Schema.$Array<Schema.Struct<{
        readonly bar: Schema.Finite;
        readonly beat: Schema.Finite;
        readonly grid: Schema.Literals<readonly ["16ths", "beat-3", "beat-5", "beat-6"]>;
    }>>;
    /** By the note's recorded time, which a shift or another grid does not change. */
    readonly fixes: Schema.$ReadonlyMap<Schema.Finite, Schema.Struct<{
        readonly shape: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly string: Schema.Finite;
            readonly fret: Schema.Finite;
        }>>>;
        readonly chord: Schema.optionalKey<Schema.NullOr<Schema.String>>;
    }>>;
}>;
export type TakeAdjustments = typeof TakeAdjustments.Type;
export declare const NO_ADJUSTMENTS: TakeAdjustments;
/** A beat of the draft: its bar (0 is the take's first) and its place in the bar's first voice. */
export type DraftBeat = {
    readonly bar: number;
    readonly beat: number;
};
export type DraftNote = {
    /** The note's key in `TakeAdjustments.fixes`. */
    readonly onsetMs: number;
    /** Where it is in the take's audio. */
    readonly audioSeconds: number;
    readonly shape: ReadonlyArray<Position>;
    readonly chord: string | null;
    /** The beats that write it: more than one where it is tied on. */
    readonly beats: ReadonlyArray<DraftBeat>;
};
export type TakeDraft = {
    /** One tab track holding the take's bars, the first at index 0. */
    readonly score: model.Score;
    readonly notes: ReadonlyArray<DraftNote>;
    /** The pitch of each open string, lowest string first, with the capo. */
    readonly tuning: ReadonlyArray<number>;
    readonly reading: Pick<TakeReading, "beats" | "unsureBeats" | "driftingBars" | "outside">;
};
/** The clock facts and note starts a draft needs of a recorded take. */
export type DraftedTake = Pick<RecordedTake, "notesMs" | "latency" | "audioStartFrame" | "sampleRate"> & {
    readonly click: Pick<RecordedTake["click"], "startFrame">;
};
/**
 * The draft of `take`, played over `bars` of `staff`, a stringed staff. `heard`
 * is what `transcribeTake` gives. Null when no note was played after the
 * count-in, or none of `bars` is in the score.
 */
export declare function draftTake(take: DraftedTake, heard: ReadonlyArray<PitchNote>, staff: model.Staff, bars: BarSpan, { shift, grids, fixes }?: TakeAdjustments): TakeDraft | null;
/** The rhythm reader supports one tempo throughout the selected bars. */
export declare function draftTempo(staff: model.Staff, bars: BarSpan): number | null;
