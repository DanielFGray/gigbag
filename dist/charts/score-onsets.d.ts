/**
 * What a score asks a player to play, in time: each moment one or more notes
 * start, with their pitches, in milliseconds from the start of a run of bars.
 * The score practice view pairs these with the notes the click engine hears.
 *
 * alphaTab's MIDI generator does the reading, so the onsets follow playback
 * exactly: repeats and alternate endings in play order, tied notes as one
 * note, grace notes before their beat, strums, and tempo changes.
 */
import type { model } from "@coderline/alphatab";
import type { Clicks } from "../click/clicks.ts";
import { type BarSpan } from "./score-bars.ts";
export type ScoreOnset = {
    /**
     * When the notes start, in ms after the first beat of the run at the
     * practice speed, like the click engine's `Note.atMs`. A strum starts at its
     * first string; a grace note before the run's first beat is negative.
     */
    readonly atMs: number;
    /** The MIDI keys that start here, low to high. */
    readonly pitches: ReadonlyArray<number>;
    /**
     * How long the longest of them sounds, in ms at the practice speed; a tie
     * lengthens it. Cut at the run's end: a note of the run's last bar that
     * rings on into the next bar sounds only as long as the click does.
     */
    readonly durationMs: number;
    /**
     * The played ticks before the run's end at which each written beat of the
     * track plays, keyed by beat, each list ascending. One map per call, shared
     * by the onsets. A jump or an alternate ending can sound a written bar
     * again inside the run, so a glide's destination is judged on the pass it
     * is due in: its beat's first tick at or after the onset's `tick`.
     */
    readonly due: ReadonlyMap<model.Beat, ReadonlyArray<number>>;
    /**
     * The written beats that produce MIDI notes in this slice, with starting beats first.
     * Delayed strum strings and later strokes through ties or slides name their
     * source beat; simile bars name the copied beats.
     */
    readonly beats: ReadonlyArray<model.Beat>;
    /** The source beats whose played start falls in this slice. */
    readonly startingBeats: ReadonlyArray<model.Beat>;
    /** The bar and tick frame for rhythm labels, including a pulled grace's own bar. */
    readonly position: {
        readonly bar: model.MasterBar;
        readonly start: number;
        readonly writtenTick: number;
    };
    /**
     * Whether these notes may start without an attack a mic can hear: every one
     * that starts here is a hammer-on or pull-off destination, a slide's
     * destination, tapped or slurred. A slide in from nowhere is picked.
     */
    readonly legato: boolean;
    /** The onset's position in MIDI ticks in alphaTab's played timeline: the tick `atMs` reads through the run's tempo map and speed. */
    readonly tick: number;
    /** The onset's offset in MIDI ticks from the start of the played bar slice it sounds in; it measures the slice, not the onset's written bar (a grace note before a bar line sounds in the previous slice, near its end). */
    readonly barTick: number;
};
export type ScoreOnsetOptions = {
    /** The track's index in `score.tracks`. All its staves and voices count. */
    readonly track: number;
    /**
     * Master bars, counted from 0. The run starts the first time playback
     * enters `first` and ends the first time it leaves `last`, so a repeat
     * inside the run plays as written, and a run inside a repeat plays once.
     * Left out, the run is the whole score as it plays, a repeat at its end included.
     */
    readonly bars?: BarSpan;
    /** The practice speed: 1 is the score's tempo, 0.5 half of it. */
    readonly speed: number;
};
/** The onsets of `track` over `bars`, in play order. Empty when the run never plays. */
export declare function scoreOnsets(score: model.Score, options: ScoreOnsetOptions): ReadonlyArray<ScoreOnset>;
/** Onsets that the listener hears as one note, in time order: each within MERGE_SECONDS of the group's first. */
export declare function attackGroups(written: ReadonlyArray<ScoreOnset>): ReadonlyArray<ReadonlyArray<ScoreOnset>>;
/**
 * The click for a run of `bars` at `speed`, as the score counts it: each bar's
 * meter gives its clicks (`clickOptionsOfTimeSignature`: a compound meter
 * clicks dotted beats), the first of each bar and of each beat group
 * (`beatGroups`, from the score's beaming when it writes one) accented, and
 * the tempo map gives their times, through repeats and tempo changes as
 * alphaTab plays them. The count-in is `countInBeats` of the first bar's
 * clicks, accented as that bar, at the run's opening tempo, and the run starts
 * one count-in beat after its last click, where `scoreOnsets` counts from. The
 * clicks end with the run. Undefined when the run never plays.
 *
 * A pick-up bar's clicks are counted back from its end, so they fall on the
 * beats of the full bar it stands for, and none is accented. A run that opens
 * with one counts in as a drummer would: the count-in is short by the
 * pick-up's whole beats, so the bar after the pick-up starts on the beat after
 * a whole number of count-in bars. An off-beat pick-up starts between clicks.
 */
export declare function scoreClicks(score: model.Score, options: ScoreOnsetOptions): Clicks | undefined;
/** One bar as the run plays it; a repeat lists its bar once for each pass. Times are ms after the run's first beat. */
export type RunBar = {
    /** The master bar, counted from 0. */
    readonly bar: number;
    readonly startMs: number;
    readonly endMs: number;
    /** Where the click falls in this bar. */
    readonly beatsMs: ReadonlyArray<number>;
};
/** The bars of a run in play order, counted like `scoreOnsets`; the last one's `endMs` is where the run ends. */
export declare function scoreRunBars(score: model.Score, options: ScoreOnsetOptions): ReadonlyArray<RunBar>;
