/**
 * Rhythm figure labels for each written onset (docs/design/score-practice.md,
 * "Rhythm figures"): where in its beat the onset falls, what the written score
 * puts around it, and the shape of the figure it sits in. The labels read the
 * written score only — the onsets' ticks and each bar's time signature — so
 * they are fixed per piece and can be computed once.
 */
import { model } from "@coderline/alphatab";
import { clickOptionsOfTimeSignature } from "../click/timing.js";
import { barTimeSignature, ticksPerBeatOf } from "./score-bars.js";
/**
 * Labels each onset of a run of onsets, in play order: `labels[i]` labels
 * `onsets[i]`. The run is the array it is given — a practice run's onsets, or
 * a whole piece's — and its edges bound the labels: an onset at an end has no
 * neighbour onset to measure its cell against, "the next beat empty" is
 * judged on the array, and the first onset is the first note of the run.
 */
export function rhythmLabels(onsets) {
    const attackedTicks = new Set(onsets.map((onset) => onset.tick));
    // The labels see only the bars their onsets name: a beat beyond the last onset's bar is not written as far as they know, so it is not "empty" there.
    const last = onsets.at(-1);
    const horizon = last === undefined ? 0 : last.tick - attacksOf(last)[0].playbackStart + barOf(last).calculateDuration();
    // A grace note is squeezed in beside the beat, not on it: it stays out of the gap chain, so its neighbours measure past it.
    const grace = onsets.map(isGrace);
    const before = new Array(onsets.length);
    const after = new Array(onsets.length);
    let plain = -1;
    for (let i = 0; i < onsets.length; i++) {
        before[i] = plain < 0 ? undefined : plain;
        if (!grace[i])
            plain = i;
    }
    plain = -1;
    for (let i = onsets.length - 1; i >= 0; i--) {
        after[i] = plain < 0 ? undefined : plain;
        if (!grace[i])
            plain = i;
    }
    return onsets.map((onset, i) => {
        const beat = attacksOf(onset)[0];
        const bar = barOf(onset);
        const meter = barTimeSignature(bar);
        const unit = ticksPerBeatOf(meter);
        const { beatsPerBar, subdivision } = clickOptionsOfTimeSignature(meter);
        // A pick-up bar is written short; its onsets sit where the full bar it stands for puts them, like the click counts them.
        const shift = bar.isAnacrusis ? beatsPerBar * unit - bar.calculateDuration() : 0;
        // The written grid the beat sits on: a plain beat's written position is its display start (an on-beat grace squeezes the played span before it, and a grace alphaTab pulls before its bar displays at its bar's start), while a grace note reads where it attacks.
        const offset = mod((grace[i] ? beat.playbackStart : beat.displayStart) + shift, unit);
        const place = placeInBeat(offset, unit, subdivision === 3);
        const previous = attacksOf(onset).map((attacking) => attacking.previousBeat);
        const tags = [];
        if (previous.some((prev) => prev?.isRest === true))
            tags.push("after a rest");
        if (previous.some(isTiedBeat))
            tags.push("after a tie");
        if (previous.some((prev) => prev !== null && !prev.isRest && prev.playbackDuration > unit)) {
            tags.push("after a long note");
        }
        // The next beat position, in the played frame the onsets' ticks count in: a squeezed attack sounds late by its grace's length, and a pulled grace early.
        const nextBeat = onset.tick + unit - mod(beat.playbackStart + shift, unit);
        if (place !== "on the beat" && nextBeat < horizon && !attackedTicks.has(nextBeat))
            tags.push("syncopated");
        if (i === 0)
            tags.push("first note of a run");
        // The written gaps: the played tick of a beat an on-beat grace squeezes runs late by the squeeze, so the chain reads each onset's written position.
        const at = writtenTick(onset);
        const gapBefore = before[i] === undefined ? undefined : at - writtenTick(onsets[before[i]]);
        const gapAfter = after[i] === undefined ? undefined : writtenTick(onsets[after[i]]) - at;
        return { place, tags, cell: grace[i] ? null : cellOf(gapBefore, gapAfter, place) };
    });
}
/** A positive remainder: alphaTab pulls a grace note before its own bar, so a beat's offset in its own bar can be negative. */
const mod = (value, by) => ((value % by) + by) % by;
/**
 * Where an onset at `offset` ticks into its beat falls. Twelve steps cover
 * both grids on one scale: a simple beat names its straight sixteenths
 * (0, 3, 6, 9) and its triplet divisions (4, 8); a dotted beat is three
 * eighths (0, 4, 8), so its finer steps have no name.
 */
const placeInBeat = (offset, unit, dotted) => {
    const step = (offset * 12) / unit;
    if (!Number.isInteger(step))
        return "other tuplet";
    switch (step) {
        case 0:
            return "on the beat";
        case 4:
            return "triplet 2nd";
        case 8:
            return "triplet 3rd";
        case 3:
            return dotted ? "other tuplet" : "16th e";
        case 6:
            return dotted ? "other tuplet" : "offbeat 8th";
        case 9:
            return dotted ? "other tuplet" : "16th a";
        default:
            return "other tuplet";
    }
};
/** The cell an onset sits in: even gaps, an uneven ratio on the triplet grid, or the dotted ratios. */
const cellOf = (gapBefore, gapAfter, place) => {
    if (gapBefore === undefined || gapAfter === undefined)
        return null;
    if (gapBefore === gapAfter)
        return "even";
    if (place === "triplet 2nd" || place === "triplet 3rd")
        return "triplet feel";
    return gapBefore > gapAfter ? "long-short" : "short-long";
};
/**
 * The onset's beats that start a note here, so the labels read the voice that
 * plays the attack: `ScoreOnset.beats` also lists beats that other voices only
 * sound through, and a beat of tied notes or of rests starts nothing.
 */
const attacksOf = (onset) => {
    const here = onset.beats.filter((beat) => beat.playbackStart === onset.barTick);
    const attacking = here.filter((beat) => !beat.isRest && beat.notes.length > 0 && !beat.notes.every((note) => note.isTieDestination));
    // A grace note that alphaTab pulls before its own bar sounds at the end of the previous slice, so no beat of it matches `barTick`; among the rest, only such a pulled beat (negative in its own bar) can be the attack — the others only sound through and start nothing here.
    const pulled = onset.beats.filter((beat) => beat.playbackStart < 0);
    return attacking.length > 0 ? attacking : pulled.length > 0 ? pulled : here.length > 0 ? here : onset.beats;
};
/** Whether the onset is a grace note: an ornament squeezed in beside the beat, not a position of the beat's grid. */
const isGrace = (onset) => attacksOf(onset).some((beat) => beat.graceType !== model.GraceType.None);
/**
 * The onset's written position in played ticks: its own bar slice's start (the
 * played tick minus the attack's offset in its bar) plus where the beat is
 * displayed in the bar. A plain beat's display start is its written grid
 * position; an on-beat grace's squeeze makes the played tick of the note it
 * ornaments run late by the squeeze.
 */
const writtenTick = (onset) => {
    const beat = attacksOf(onset)[0];
    return onset.tick - beat.playbackStart + beat.displayStart;
};
/** The master bar index the onset's attack is written in, in the frame the labels read. */
export const barIndexOf = (onset) => barOf(onset).index;
/** A written beat that only continues a tie: no note of it starts here. */
const isTiedBeat = (beat) => beat !== null && !beat.isRest && beat.notes.length > 0 && beat.notes.every((note) => note.isTieDestination);
/**
 * The master bar the onset's attack is written in, the frame its meter, unit,
 * pick-up shift and horizon read: a cross-bar grace's beats can name two bars
 * (a beat another voice only sounds through names the earlier one), and the
 * attack's bar is the one the onset's frame measures in.
 */
const barOf = (onset) => attacksOf(onset)[0].voice.bar.masterBar;
