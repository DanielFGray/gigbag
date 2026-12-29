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
/**
 * Clears a note's derived fields. Their names are written once, here:
 * `DERIVED_FIELDS` reads them from this function. It is plain assignments because
 * a long score has tens of thousands of notes, and a loop over field names is
 * several times slower.
 */
function resetNote(note) {
    note.bendOrigin = null;
    note.hammerPullOrigin = null;
    note.hammerPullDestination = null;
    note.letRingDestination = null;
    note.palmMuteDestination = null;
    note.slideOrigin = null;
    note.tieDestination = null;
    note.isEffectSlurOrigin = false;
    note.hasEffectSlur = false;
    note.effectSlurOrigin = null;
    note.effectSlurDestination = null;
    // Two more, which alphaTab leaves out of its types.
    const untyped = note;
    untyped.effectSlur = null;
    untyped.effectSlurSegment = null;
}
/** Clears a beat's derived fields, as {@link resetNote} does a note's. */
function resetBeat(beat) {
    beat.previousBeat = null;
    beat.nextBeat = null;
    beat.minNote = null;
    beat.maxNote = null;
    beat.minStringNote = null;
    beat.maxStringNote = null;
    // Written only by Beat.finish, from the beat's notes and the beat before a rest.
    beat.isLetRing = false;
    beat.isPalmMute = false;
    beat.tupletGroup = null;
    beat.graceGroup = null;
    beat.graceIndex = -1;
    beat.displayStart = 0;
    beat.playbackStart = 0;
    beat.displayDuration = 0;
    beat.playbackDuration = 0;
    beat.isEffectSlurOrigin = false;
    beat.effectSlurOrigin = null;
    beat.effectSlurDestination = null;
}
function resetPedal(marker) {
    marker.nextPedalMarker = null;
    marker.previousPedalMarker = null;
}
/** The names of the fields a reset function writes. */
function fieldsOf(reset) {
    const written = {};
    // The function only assigns, so a bare object stands in for the model object.
    reset(written);
    return Object.keys(written);
}
/**
 * The derived fields of each model class, which the history does not record. The
 * underscored ones are alphaTab's private caches. A field missing here is recorded
 * as if it were authored: the history then holds more than it needs, and is still exact.
 */
export const DERIVED_FIELDS = new Map([
    [model.Note.prototype, new Set(["id", "index", ...fieldsOf(resetNote)])],
    [model.Beat.prototype, new Set(["id", "index", "noteStringLookup", "noteValueLookup", ...fieldsOf(resetBeat)])],
    [model.Voice.prototype, new Set(["id", "index", "shortestDuration", "_beatLookup", "_isEmpty", "_isRestOnly"])],
    [
        model.Bar.prototype,
        new Set(["id", "index", "previousBar", "nextBar", "shortestDuration", "_filledVoices", "_isEmpty", "_isRestOnly"]),
    ],
    [model.SustainPedalMarker.prototype, new Set(fieldsOf(resetPedal))],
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
            bar.sustainPedals.forEach(resetPedal);
            bar.voices.forEach((voice, voiceIndex) => {
                voice.bar = bar;
                voice.index = voiceIndex;
                voice.beats.forEach((beat, beatIndex) => placeBeat(voice, beat, beatIndex));
            });
        });
    }
    for (const beat of beatsOf(score))
        for (const note of beat.notes)
            releaseLinks(score, note);
    score.finish(settings);
    numberObjects(score);
}
/**
 * Gives each bar, voice, beat and note an id of its own within the score. alphaTab
 * counts ids from 0 again for each score it loads, so an object made after another
 * load can have the id of one already here, and the Guitar Pro exporter, which
 * finds notes by id, then writes one in the other's place.
 */
function numberObjects(score) {
    let bars = 0;
    let voices = 0;
    let beats = 0;
    let notes = 0;
    for (const staff of stavesOf(score)) {
        for (const bar of staff.bars) {
            bar.id = bars++;
            for (const voice of bar.voices) {
                voice.id = voices++;
                for (const beat of voice.beats) {
                    beat.id = beats++;
                    for (const note of beat.notes)
                        note.id = notes++;
                }
            }
        }
    }
}
/**
 * Leaves each fermata on one beat only, for `score.finish` to place again from
 * where that beat then is. alphaTab keeps a fermata on its beat and also on the
 * bar, by tick, and `finish` gives the bar's fermata to every later beat on that
 * tick, in other voices and tracks too. Those beats hold a copy, not a fermata of
 * their own: the first beat that holds it, in the order `finish` goes, is the one
 * that carries it. `settle` does this; do it before an edit too, so that the
 * fermata goes where the edit takes its beat, and goes out with it.
 */
export function liftFermatas(score) {
    score.masterBars.forEach((masterBar, index) => {
        const marks = masterBar.fermata;
        if (!marks?.size)
            return;
        const carried = new Set();
        for (const staff of stavesOf(score)) {
            for (const voice of staff.bars[index]?.voices ?? []) {
                for (const beat of voice.beats) {
                    if (!beat.fermata)
                        continue;
                    if (carried.has(beat.fermata))
                        beat.fermata = null;
                    else
                        carried.add(beat.fermata);
                }
            }
        }
        for (const [tick, fermata] of marks)
            if (carried.has(fermata))
                marks.delete(tick);
    });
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
/**
 * Whether a note is in a beat of any score, this one or another. A note an edit
 * took out is in none, so it can go in again.
 */
export function isPlaced(note) {
    // alphaTab types every parent as set, and a new note or a bar outside a score has none.
    const score = note.beat?.voice?.bar?.staff?.track?.score;
    return !!score && holdsNote(score, note);
}
function placeBeat(voice, beat, index) {
    resetBeat(beat);
    beat.voice = voice;
    beat.index = index;
    beat.noteStringLookup.clear();
    beat.noteValueLookup.clear();
    beat.notes.forEach((note, noteIndex) => {
        resetNote(note);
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
