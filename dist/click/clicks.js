import { Iterable, Schema } from "effect";
import { countInBeats } from "./click.js";
export const CountIn = Schema.Struct({
    beats: Schema.Finite,
    beatsPerBar: Schema.Finite,
    /** The accented clicks of a bar, counted from 0. */
    accents: Schema.Array(Schema.Finite),
    secondsPerBeat: Schema.Finite,
});
/**
 * A click at one tempo until stopped: `bpm` clicks a minute, `beatsPerBar` to
 * a bar, the first of each accented, after a count-in of
 * `countInBeats(beatsPerBar)`.
 */
export const steadyClicks = (bpm, beatsPerBar) => {
    const secondsPerBeat = 60 / bpm;
    const beats = countInBeats(beatsPerBar);
    const countIn = { beats, beatsPerBar, accents: [0], secondsPerBeat };
    return {
        countIn,
        startSeconds: beats * secondsPerBeat,
        clicks: Iterable.makeBy((n) => gridClick(beats + n, countIn)),
    };
};
/** The count-in's clicks, then the run's: everything the click plays, in order. */
export const playOrder = ({ countIn, clicks }) => Iterable.appendAll(Iterable.makeBy((n) => gridClick(n, countIn), { length: countIn.beats }), clicks);
/**
 * Click `n` of a steady grid. Each time is computed from its index, so no
 * rounding adds up over a long session.
 */
const gridClick = (n, { secondsPerBeat, beatsPerBar, accents }) => ({
    seconds: n * secondsPerBeat,
    accent: accents.includes(n % beatsPerBar),
});
