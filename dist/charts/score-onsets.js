/**
 * What a score asks a player to play, in time: each moment one or more notes
 * start, with their pitches, in milliseconds from the start of a run of bars.
 * The score practice view pairs these with the notes the click engine hears.
 *
 * alphaTab's MIDI generator does the reading, so the onsets follow playback
 * exactly: repeats and alternate endings in play order, tied notes as one
 * note, grace notes before their beat, strums, and tempo changes.
 */
import { midi } from "@coderline/alphatab";
import { countInBeats } from "../click/click.js";
import { MERGE_SECONDS } from "../click/listener.js";
import { beatGroups, clickOptionsOfTimeSignature } from "../click/timing.js";
import { barTimeSignature, TICKS_PER_QUARTER, ticksPerBeatOf } from "./score-bars.js";
/** The onsets of `track` over `bars`, in play order. Empty when the run never plays. */
export function scoreOnsets(score, options) {
    const run = playRun(score, options);
    if (run === undefined)
        return [];
    const { played, slices, from, to, time } = run;
    const { track } = options;
    const slurred = beatsUnderSlurs(score.tracks[track]);
    const onsets = [];
    const endMs = time(slices[to].end);
    /** Each written beat of the track at the played tick it starts on, in play order; all of them before the run's end. */
    const beatStarts = [];
    // A grace note before a bar's first beat sounds in the previous bar's slice:
    // look one slice either side, and keep the onsets whose beats belong to the run.
    for (let i = Math.max(0, from - 1); i <= Math.min(slices.length - 1, to + 1); i++) {
        const slice = slices[i];
        for (const beatSlice of beatSlicesOf(slice)) {
            if (i <= to) {
                for (const item of beatSlice.highlightedBeats) {
                    // A beat still ringing from before is listed with its own earlier
                    // start, and was recorded in the slice it starts in.
                    if (trackOf(item.beat) === track &&
                        item.playbackStart >= beatSlice.start &&
                        item.playbackStart < beatSlice.end) {
                        beatStarts.push({ beat: item.beat, at: slice.start + item.playbackStart });
                    }
                }
            }
            const beats = beatSlice.highlightedBeats.map((item) => item.beat).filter((beat) => trackOf(beat) === track);
            const home = beats.some((beat) => beat.voice.bar.index !== slice.masterBar.index) ? i + 1 : i;
            if (beats.length === 0 || home < from || home > to)
                continue;
            const start = slice.start + beatSlice.start;
            const end = slice.start + beatSlice.end;
            const notes = played.notes.filter((note) => note.start >= start && note.start < end);
            // A beat of rests or of tied notes starts nothing.
            if (notes.length === 0)
                continue;
            const first = Math.min(...notes.map((note) => note.start));
            const starting = startingNotes(beatSlice).filter((note) => trackOf(note.beat) === track);
            const atMs = time(first);
            onsets.push({
                atMs,
                pitches: [...new Set(notes.map((note) => note.key))].sort((a, b) => a - b),
                durationMs: Math.min(Math.max(...notes.map((note) => time(note.start + note.length) - time(note.start))), endMs - atMs),
                beats,
                // None starts here when alphaTab re-strikes a held note (a trill, a tremolo): those are attacks.
                legato: starting.length > 0 && starting.every((note) => isLegato(note, slurred)),
                tick: start,
                barTick: beatSlice.start,
            });
        }
    }
    // The onsets ascend in `tick`, so each due set begins where the previous one's window ended.
    let windowStart = 0;
    return onsets.map((onset) => {
        while (windowStart < beatStarts.length && beatStarts[windowStart].at < onset.tick)
            windowStart++;
        const due = new Set();
        for (let k = windowStart; k < beatStarts.length; k++)
            due.add(beatStarts[k].beat);
        return { ...onset, due };
    });
}
/** Onsets that the listener hears as one note, in time order: each within MERGE_SECONDS of the group's first. */
export function attackGroups(written) {
    const groups = [];
    for (const onset of [...written].sort((a, b) => a.atMs - b.atMs)) {
        const last = groups.at(-1);
        if (last === undefined || onset.atMs - last[0].atMs >= MERGE_SECONDS * 1000)
            groups.push([onset]);
        else
            last.push(onset);
    }
    return groups;
}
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
export function scoreClicks(score, options) {
    const run = playRun(score, options);
    if (run === undefined)
        return undefined;
    const { slices, first, from, to, time } = run;
    const opening = clickOfBar(first);
    const secondsPerBeat = time(first.start + opening.ticksPerClick) / 1000;
    const minCountIn = countInBeats(opening.beatsPerBar);
    const pickUpTicks = first.masterBar.isAnacrusis ? first.end - first.start : 0;
    const pickUpBeats = Math.floor(pickUpTicks / opening.ticksPerClick);
    const extraBars = Math.max(0, Math.ceil((4 - (minCountIn - pickUpBeats)) / opening.beatsPerBar));
    const fullCountIn = minCountIn + extraBars * opening.beatsPerBar;
    const beats = fullCountIn - pickUpBeats;
    const startSeconds = fullCountIn * secondsPerBeat - time(first.start + pickUpTicks) / 1000;
    const clicks = slices.slice(from, to + 1).flatMap((slice) => {
        const { accents } = clickOfBar(slice);
        return clickTicksOf(slice).map((tick, n) => ({
            seconds: startSeconds + time(tick) / 1000,
            accent: !slice.masterBar.isAnacrusis && accents.includes(n),
        }));
    });
    return {
        countIn: { beats, beatsPerBar: opening.beatsPerBar, accents: opening.accents, secondsPerBeat },
        startSeconds,
        clicks,
    };
}
/** The bars of a run in play order, counted like `scoreOnsets`; the last one's `endMs` is where the run ends. */
export function scoreRunBars(score, options) {
    const run = playRun(score, options);
    if (run === undefined)
        return [];
    const { slices, from, to, time } = run;
    return slices.slice(from, to + 1).map((slice) => ({
        bar: slice.masterBar.index,
        startMs: time(slice.start),
        endMs: time(slice.end),
        beatsMs: clickTicksOf(slice).map(time),
    }));
}
/** The ticks a bar's clicks fall on. A pick-up bar's are counted back from its end. */
function clickTicksOf(slice) {
    const { beatsPerBar, ticksPerClick } = clickOfBar(slice);
    const length = slice.end - slice.start;
    const first = slice.masterBar.isAnacrusis ? length % ticksPerClick : 0;
    const count = Math.min(beatsPerBar, Math.ceil((length - first) / ticksPerClick));
    return Array.from({ length: count }, (_, n) => slice.start + first + n * ticksPerClick);
}
/** A bar's clicks: how many, how far apart in ticks, and which are accented. */
function clickOfBar({ masterBar: bar }) {
    const meter = barTimeSignature(bar);
    const { beatsPerBar } = clickOptionsOfTimeSignature(meter);
    const ticksPerClick = ticksPerBeatOf(meter);
    const groups = beatGroups(meter).map((sixteenths) => (sixteenths * TICKS_PER_QUARTER) / 4);
    // Groups of one click each would accent every click.
    const starts = groups.every((ticks) => ticks <= ticksPerClick) ? [0] : startsOf(groups);
    const accents = Array.from({ length: beatsPerBar }, (_, n) => n).filter((n) => starts.includes(n * ticksPerClick));
    return { beatsPerBar, ticksPerClick, accents };
}
const startsOf = (lengths) => lengths.map((_, i) => lengths.slice(0, i).reduce((sum, length) => sum + length, 0));
/**
 * alphaTab's playback of `track`, the slices of the run of `bars` in it, and
 * the time of a tick in ms after the run's first beat at `speed`.
 */
function playRun(score, { track, bars, speed }) {
    const played = playScore(score, track);
    const slices = played.masterBars;
    const from = bars === undefined ? 0 : slices.findIndex((slice) => slice.masterBar.index === bars.first);
    if (from === -1)
        return undefined;
    const to = bars === undefined
        ? slices.length - 1
        : slices.findIndex((slice, i) => i >= from && slice.masterBar.index === bars.last);
    if (to === -1)
        return undefined;
    const first = slices[from];
    if (first === undefined)
        return undefined;
    const msAt = tickToMs(played.tempos);
    const zero = msAt(first.start);
    return { played, slices, first, from, to, time: (tick) => (msAt(tick) - zero) / speed };
}
/** alphaTab's playback of the score: the notes of `track`, the tempo changes, and the slices in play order. */
function playScore(score, track) {
    const notes = [];
    const tempos = [];
    const generator = new midi.MidiFileGenerator(score, null, {
        addNote: (noteTrack, start, length, key) => {
            if (noteTrack === track)
                notes.push({ start, length, key });
        },
        addTempo: (tick, bpm) => {
            tempos.push({ tick, bpm });
        },
        addTimeSignature: () => { },
        addRest: () => { },
        addControlChange: () => { },
        addProgramChange: () => { },
        addNoteBend: () => { },
        addBend: () => { },
        finishTrack: () => { },
        addTickShift: () => { },
        addMetronome: () => { },
    });
    generator.generate();
    return { notes, tempos, masterBars: generator.tickLookup.masterBars };
}
/** A master bar slice's beat slices, in order. Their ticks are counted from the slice's start. */
function beatSlicesOf(slice) {
    const out = [];
    for (let beat = slice.firstBeat; beat !== null; beat = beat === slice.lastBeat ? null : beat.nextBeat)
        out.push(beat);
    return out;
}
/**
 * The written notes that start in a beat slice. Its beats include those still
 * ringing from before, and a tied note only rings on.
 */
const startingNotes = (slice) => slice.highlightedBeats
    .filter((item) => item.playbackStart >= slice.start && item.playbackStart < slice.end)
    .flatMap((item) => item.beat.notes)
    .filter((note) => !note.isTieDestination);
const isLegato = (note, slurred) => note.isHammerPullDestination ||
    note.slideOrigin !== null ||
    note.isLeftHandTapped ||
    note.beat.tap ||
    note.beat.isLegatoDestination ||
    slurred.has(note.beat);
/** The beats a slur passes over or ends on. alphaTab marks only the one note it ends on. */
function beatsUnderSlurs(track) {
    const under = new Set();
    const notes = (track?.staves ?? [])
        .flatMap((staff) => staff.bars)
        .flatMap((bar) => bar.voices)
        .flatMap((voice) => voice.beats)
        .flatMap((beat) => beat.notes);
    // From each end: it keeps its own origin, while an origin keeps only one of its ends.
    for (const { beat: end, slurOrigin } of notes) {
        if (slurOrigin === null)
            continue;
        under.add(end);
        let next = slurOrigin.beat.nextBeat;
        while (next !== null && next.absolutePlaybackStart < end.absolutePlaybackStart) {
            under.add(next);
            next = next.nextBeat;
        }
    }
    return under;
}
const trackOf = (beat) => beat.voice.bar.staff.track.index;
/** Milliseconds since tick 0 at each tick, through the tempo changes (sorted by tick, the first at 0). */
function tickToMs(tempos) {
    const changes = [...tempos].sort((a, b) => a.tick - b.tick);
    return (tick) => {
        let ms = 0;
        let at = 0;
        let bpm = changes[0]?.bpm ?? DEFAULT_BPM;
        for (const change of changes) {
            if (change.tick >= tick)
                break;
            ms += msOfTicks(change.tick - at, bpm);
            at = change.tick;
            bpm = change.bpm;
        }
        return ms + msOfTicks(tick - at, bpm);
    };
}
const msOfTicks = (ticks, bpm) => (ticks / TICKS_PER_QUARTER) * (60_000 / bpm);
/** alphaTab's tempo for a score with no tempo marking. */
const DEFAULT_BPM = 120;
