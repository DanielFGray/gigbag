import { Schema } from "effect";
/** One click: when it sounds, in seconds after the count-in's first click, and whether it starts a bar or a beat group. */
export interface Click {
    readonly seconds: number;
    readonly accent: boolean;
}
/** What the click plays: a steady count-in, then the run's clicks. */
export interface Clicks {
    /** `beats` clicks `secondsPerBeat` apart from 0, `beatsPerBar` to a bar, those at `accents` accented. */
    readonly countIn: CountIn;
    /**
     * When the run starts, in seconds after the count-in's first click: the
     * moment notes are timed from (`Note.atMs`). It falls between clicks before
     * a pick-up that starts off the beat.
     */
    readonly startSeconds: number;
    /**
     * The run's clicks in time order. They may go on until the click is stopped
     * (`steadyClicks`) or end with the run (`scoreClicks`). Each iteration
     * starts again from the first, so one value serves any number of takes.
     */
    readonly clicks: Iterable<Click>;
}
export declare const CountIn: Schema.Struct<{
    readonly beats: Schema.Finite;
    readonly beatsPerBar: Schema.Finite;
    /** The accented clicks of a bar, counted from 0. */
    readonly accents: Schema.$Array<Schema.Finite>;
    readonly secondsPerBeat: Schema.Finite;
}>;
export type CountIn = typeof CountIn.Type;
/**
 * A click at one tempo until stopped: `bpm` clicks a minute, `beatsPerBar` to
 * a bar, the first of each accented, after a count-in of
 * `countInBeats(beatsPerBar)`.
 */
export declare const steadyClicks: (bpm: number, beatsPerBar: number) => Clicks;
/** The count-in's clicks, then the run's: everything the click plays, in order. */
export declare const playOrder: ({ countIn, clicks }: Clicks) => Iterable<Click>;
