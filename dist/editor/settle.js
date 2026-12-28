/**
 * The two kinds of state in alphaTab's score model. Authored state is what a
 * person or a file wrote: the beats of a voice, a fret, a hammer-on mark. Derived
 * state is what alphaTab works out from it in `score.finish`: indexes, previous
 * and next links, positions in ticks, slur objects.
 *
 * `score.finish` is written for a score fresh from an importer. On an edited score
 * it leaves the links it no longer finds and keeps values it only fills in once,
 * so `settle` clears the derived state first.
 */
import { model } from "@coderline/alphatab";
const NOTE = {
    bendOrigin: null,
    hammerPullOrigin: null,
    hammerPullDestination: null,
    letRingDestination: null,
    palmMuteDestination: null,
    slideOrigin: null,
    tieDestination: null,
    isEffectSlurOrigin: false,
    hasEffectSlur: false,
    effectSlurOrigin: null,
    effectSlurDestination: null,
};
/** Two more, which alphaTab leaves out of its types. */
const NOTE_INTERNAL = { effectSlur: null, effectSlurSegment: null };
const BEAT = {
    previousBeat: null,
    nextBeat: null,
    minNote: null,
    maxNote: null,
    minStringNote: null,
    maxStringNote: null,
    // Written only by Beat.finish, from the beat's notes and the beat before a rest.
    isLetRing: false,
    isPalmMute: false,
    tupletGroup: null,
    graceGroup: null,
    graceIndex: -1,
    displayStart: 0,
    playbackStart: 0,
    displayDuration: 0,
    playbackDuration: 0,
    isEffectSlurOrigin: false,
    effectSlurOrigin: null,
    effectSlurDestination: null,
};
const PEDAL = { nextPedalMarker: null, previousPedalMarker: null };
// As entries, because a loop over them is several times faster than Object.assign,
// and a long score has tens of thousands of notes.
const NOTE_RESET = Object.entries({ ...NOTE, ...NOTE_INTERNAL });
const BEAT_RESET = Object.entries(BEAT);
const PEDAL_RESET = Object.entries(PEDAL);
/**
 * The derived fields of each model class, which the history does not record. The
 * underscored ones are alphaTab's private caches. A field missing here is recorded
 * as if it were authored: the history then holds more than it needs, and is still exact.
 */
export const DERIVED_FIELDS = new Map([
    [model.Note.prototype, new Set(["index", ...NOTE_RESET.map(([key]) => key)])],
    [model.Beat.prototype, new Set(["index", "noteStringLookup", "noteValueLookup", ...BEAT_RESET.map(([key]) => key)])],
    [model.Voice.prototype, new Set(["index", "shortestDuration", "_beatLookup", "_isEmpty", "_isRestOnly"])],
    [
        model.Bar.prototype,
        new Set(["index", "previousBar", "nextBar", "shortestDuration", "_filledVoices", "_isEmpty", "_isRestOnly"]),
    ],
    [model.SustainPedalMarker.prototype, new Set(Object.keys(PEDAL))],
    [model.Staff.prototype, new Set(["_filledVoices"])],
    [
        model.MasterBar.prototype,
        new Set([
            "index",
            "previousMasterBar",
            "nextMasterBar",
            "start",
            "repeatGroup",
            "actualBeamingRules",
            "anacrusisOffset",
            "_realBarNumber",
        ]),
    ],
    [model.Score.prototype, new Set(["_currentRepeatGroup", "_openedRepeatGroups", "_properlyOpenedRepeatGroups"])],
]);
/**
 * Derives the score's state again from what is authored. An object needs only to be
 * in its parent's list: its index, its parent and its links follow from there.
 */
export function settle(score, settings) {
    liftFermatas(score);
    score.masterBars.forEach((masterBar, index) => {
        masterBar.score = score;
        masterBar.index = index;
        masterBar.previousMasterBar = score.masterBars[index - 1] ?? null;
        masterBar.nextMasterBar = score.masterBars[index + 1] ?? null;
        masterBar.start = 0;
    });
    score.rebuildRepeatGroups();
    for (const staff of stavesOf(score)) {
        // alphaTab only ever adds to the staff's filled voices.
        staff.filledVoices.clear();
        staff.filledVoices.add(0);
        staff.bars.forEach((bar, index) => {
            bar.staff = staff;
            bar.index = index;
            bar.previousBar = staff.bars[index - 1] ?? null;
            bar.nextBar = staff.bars[index + 1] ?? null;
            for (const marker of bar.sustainPedals)
                reset(marker, PEDAL_RESET);
            bar.voices.forEach((voice, voiceIndex) => {
                voice.bar = bar;
                voice.index = voiceIndex;
                voice.beats.forEach((beat, beatIndex) => resetBeat(voice, beat, beatIndex));
            });
        });
    }
    for (const beat of beatsOf(score))
        for (const note of beat.notes)
            releaseLinks(score, note);
    score.finish(settings);
}
/**
 * Takes each beat's fermata off its bar, for `score.finish` to put back where the
 * beat then is. alphaTab keeps a fermata on the beat and also on the bar, by tick,
 * and gives the bar's fermata to any beat that lands on that tick. `settle` does it
 * for the beats in the score; do it before an edit too, for the beats the edit removes.
 */
export function liftFermatas(score) {
    for (const staff of stavesOf(score)) {
        staff.bars.forEach((bar, index) => {
            const fermatas = score.masterBars[index]?.fermata;
            if (!fermatas?.size)
                return;
            const held = new Set(bar.voices.flatMap((voice) => voice.beats.map((beat) => beat.fermata)));
            for (const [tick, fermata] of fermatas)
                if (held.has(fermata))
                    fermatas.delete(tick);
        });
    }
}
/** Whether a voice is part of the score as it stands, and not taken out or from another score. */
export function holdsVoice(score, voice) {
    const { bar } = voice;
    const staff = bar?.staff;
    return (staff?.track?.score === score &&
        score.tracks[staff.track.index] === staff.track &&
        staff.track.staves[staff.index] === staff &&
        staff.bars[bar.index] === bar &&
        bar.voices[voice.index] === voice);
}
/** Whether a beat is part of the score as it stands. */
export function holdsBeat(score, beat) {
    return !!beat.voice && beat.voice.beats[beat.index] === beat && holdsVoice(score, beat.voice);
}
/** Whether a note is part of the score as it stands. */
export function holdsNote(score, note) {
    return !!note.beat && note.beat.notes[note.index] === note && holdsBeat(score, note.beat);
}
function reset(target, fields) {
    const writable = target;
    for (const [key, value] of fields)
        writable[key] = value;
}
function resetBeat(voice, beat, index) {
    reset(beat, BEAT_RESET);
    beat.voice = voice;
    beat.index = index;
    beat.noteStringLookup.clear();
    beat.noteValueLookup.clear();
    beat.notes.forEach((note, noteIndex) => {
        reset(note, NOTE_RESET);
        note.beat = beat;
        note.index = noteIndex;
        if (note.string >= 0)
            beat.noteStringLookup.set(note.string, note);
    });
}
/**
 * Drops a note's links that alphaTab finds again itself, and those to notes no
 * longer in the score. The rest stay: an importer (MusicXML) links notes across
 * strings and voices, which alphaTab's own search would not find.
 */
function releaseLinks(score, note) {
    const { tieOrigin, slideTarget, slurOrigin, slurDestination } = note;
    if (tieOrigin && (!holdsNote(score, tieOrigin) || (note.isTieDestination && isOnSameLine(tieOrigin, note)))) {
        note.tieOrigin = null;
    }
    const slidesToTarget = note.slideOutType === model.SlideOutType.Shift || note.slideOutType === model.SlideOutType.Legato;
    if (slideTarget && (!holdsNote(score, slideTarget) || (slidesToTarget && isOnSameLine(note, slideTarget)))) {
        note.slideTarget = null;
    }
    if (slurOrigin && !holdsNote(score, slurOrigin)) {
        note.slurOrigin = null;
        note.isSlurDestination = false;
    }
    if (slurDestination && !holdsNote(score, slurDestination))
        note.slurDestination = null;
}
/** Whether two notes are on one string of one voice, where alphaTab looks for a tie or slide's other end. */
function isOnSameLine(a, b) {
    const from = a.beat.voice;
    const to = b.beat.voice;
    return a.string === b.string && from.index === to.index && from.bar.staff === to.bar.staff;
}
function* stavesOf(score) {
    for (const track of score.tracks)
        yield* track.staves;
}
function* beatsOf(score) {
    for (const staff of stavesOf(score)) {
        for (const bar of staff.bars)
            for (const voice of bar.voices)
                yield* voice.beats;
    }
}
