/**
 * The editor's first commands, over alphaTab's score model: notes, beat
 * properties, rests and bars. Each one is a labelled {@link ScoreCommand} whose
 * inverse reverses it exactly; the history in `editor` applies them. A command
 * touches only what its arguments name — the editor settles the score's derived
 * state after every application.
 */
import { model } from "@coderline/alphatab";
import { command } from "./change.js";
/** The command that puts a built note into a beat: tab and drum entry over a chosen beat. */
export function addNote(beat, note) {
    if (note.beat && note.beat !== beat)
        throw new Error("the note already belongs to another beat");
    return command(noteLabel(note), apply, reverse);
    function apply() {
        beat.addNote(note);
        refreshBeat(beat);
    }
    function reverse() {
        beat.removeNote(note);
        refreshBeat(beat);
    }
}
/** The command that takes a note out of its beat, keeping the note for the undo. */
export function removeNote(note) {
    const beat = note.beat;
    if (!beat)
        throw new Error("the note belongs to no beat");
    return command(`remove ${noteLabel(note)}`, apply, reverse);
    function apply() {
        beat.removeNote(note);
        refreshBeat(beat);
    }
    function reverse() {
        beat.addNote(note);
        refreshBeat(beat);
    }
}
/** The command that puts a note on a fret. Fret 0 is the nut. */
export function setFret(note, fret) {
    let previous = note.fret;
    return command(`fret ${fret}`, apply, reverse);
    function apply() {
        previous = note.fret;
        note.fret = fret;
    }
    function reverse() {
        note.fret = previous;
    }
}
/** The command that marks a note as a ghost note, or takes the mark off. */
export function setGhost(note, ghost) {
    let previous = note.isGhost;
    return command(ghost ? "ghost note" : "no ghost note", apply, reverse);
    function apply() {
        previous = note.isGhost;
        note.isGhost = ghost;
    }
    function reverse() {
        note.isGhost = previous;
    }
}
/** The command that sets a note's accentuation. */
export function setAccent(note, accent) {
    let previous = note.accentuated;
    return command(`accent ${model.AccentuationType[accent].toLowerCase()}`, apply, reverse);
    function apply() {
        previous = note.accentuated;
        note.accentuated = accent;
    }
    function reverse() {
        note.accentuated = previous;
    }
}
/** The command that sets a beat's dynamics; the score's finish passes them on to its notes. */
export function setDynamics(beat, dynamics) {
    let previous = beat.dynamics;
    return command(`dynamics ${model.DynamicValue[dynamics].toLowerCase()}`, apply, reverse);
    function apply() {
        previous = beat.dynamics;
        beat.dynamics = dynamics;
    }
    function reverse() {
        beat.dynamics = previous;
    }
}
/** The command that sets a beat's note length. */
export function setDuration(beat, duration) {
    let previous = beat.duration;
    return command(`beat length ${model.Duration[duration].toLowerCase()}`, apply, reverse);
    function apply() {
        previous = beat.duration;
        beat.duration = duration;
    }
    function reverse() {
        beat.duration = previous;
    }
}
/**
 * The command that inserts a rest at `index` in a voice's beats, as a pick from a
 * rest palette does. The beat is a rest, not an empty beat, so the score's finish
 * draws and times it as one.
 */
export function insertRest(voice, index, duration) {
    checkBeatIndex(voice, index);
    const rest = new model.Beat();
    rest.duration = duration;
    return command("add rest", apply, reverse);
    function apply() {
        rest.voice = voice;
        voice.beats.splice(index, 0, rest);
    }
    function reverse() {
        const at = voice.beats.indexOf(rest);
        if (at < 0)
            throw new Error("the rest beat to remove is not in the voice");
        voice.beats.splice(at, 1);
    }
}
/** The command that removes a beat, keeping it for the undo. */
export function removeBeat(beat) {
    const voice = beat.voice;
    const at = voice.beats.indexOf(beat);
    if (at < 0)
        throw new Error("the beat is not in its voice");
    return command("remove beat", apply, reverse);
    function apply() {
        voice.beats.splice(voice.beats.indexOf(beat), 1);
    }
    function reverse() {
        voice.beats.splice(at, 0, beat);
    }
}
/**
 * The command that inserts an empty bar before the bar at `index` (or after the
 * last bar, when `index` is the bar count). The bar takes the given time
 * signature, else the one the bar before it has (or 4/4 at the start), one
 * full-bar rest in its first voice, and as many voices as the staff's first bar
 * has.
 */
export function insertBar(score, index, timeSignature) {
    checkBarSlot(score, index);
    return command("insert bar", apply, reverse);
    function apply() {
        const masterBar = new model.MasterBar();
        masterBar.score = score;
        const before = score.masterBars[index - 1];
        masterBar.timeSignatureNumerator = timeSignature?.numerator ?? before?.timeSignatureNumerator ?? 4;
        masterBar.timeSignatureDenominator = timeSignature?.denominator ?? before?.timeSignatureDenominator ?? 4;
        score.masterBars.splice(index, 0, masterBar);
        relinkMasterBars(score);
        for (const track of score.tracks) {
            for (const staff of track.staves) {
                const bar = new model.Bar();
                bar.staff = staff;
                const prior = staff.bars[index - 1];
                if (prior) {
                    bar.clef = prior.clef;
                    bar.clefOttava = prior.clefOttava;
                    bar.keySignature = prior.keySignature;
                    bar.keySignatureType = prior.keySignatureType;
                }
                const voiceCount = staff.bars.length > 0 ? staff.bars[0].voices.length : 1;
                for (let v = 0; v < voiceCount; v++) {
                    const voice = new model.Voice();
                    bar.addVoice(voice);
                    const beat = new model.Beat();
                    if (v === 0)
                        beat.duration = model.Duration.Whole;
                    else
                        beat.isEmpty = true;
                    voice.addBeat(beat);
                }
                staff.bars.splice(index, 0, bar);
                relinkBars(staff);
            }
        }
        score.rebuildRepeatGroups();
    }
    function reverse() {
        score.masterBars.splice(index, 1);
        relinkMasterBars(score);
        for (const track of score.tracks) {
            for (const staff of track.staves) {
                staff.bars.splice(index, 1);
                relinkBars(staff);
            }
        }
        score.rebuildRepeatGroups();
    }
}
/** The command that removes the bar at `index`, keeping it and its content for the undo. */
export function removeBar(score, index) {
    checkBarIndex(score, index);
    if (score.masterBars.length <= 1)
        throw new RangeError("the last bar of the score cannot be removed");
    const masterBar = score.masterBars[index];
    const bars = [];
    for (const track of score.tracks) {
        for (const staff of track.staves) {
            const bar = staff.bars[index];
            if (bar)
                bars.push([staff, bar]);
        }
    }
    return command("remove bar", apply, reverse);
    function apply() {
        score.masterBars.splice(index, 1);
        relinkMasterBars(score);
        for (const [staff, bar] of bars) {
            staff.bars.splice(staff.bars.indexOf(bar), 1);
            relinkBars(staff);
        }
        score.rebuildRepeatGroups();
    }
    function reverse() {
        score.masterBars.splice(index, 0, masterBar);
        relinkMasterBars(score);
        for (const [staff, bar] of bars) {
            staff.bars.splice(index, 0, bar);
            relinkBars(staff);
        }
        score.rebuildRepeatGroups();
    }
}
/** A note as the undo list names it: its fret on a stringed staff, just "note" elsewhere. */
function noteLabel(note) {
    return note.isStringed ? `fret ${note.fret} on string ${note.string}` : "note";
}
/**
 * Keeps a beat's note bookkeeping true after its notes change: the indexes, the
 * notes per string, and the notes per pitch, which the score's finish fills back
 * in. alphaTab's own `addNote` and `removeNote` leave a removed note behind in the
 * pitch lookup and never re-index, so the commands do it here.
 */
function refreshBeat(beat) {
    beat.noteValueLookup.clear();
    beat.noteStringLookup.clear();
    beat.notes.forEach((note, index) => {
        note.index = index;
        if (note.string >= 0)
            beat.noteStringLookup.set(note.string, note);
    });
}
/** Rewires the master bars' indexes and previous/next chain after the list changed. */
function relinkMasterBars(score) {
    score.masterBars.forEach((masterBar, index) => {
        masterBar.index = index;
        masterBar.previousMasterBar = score.masterBars[index - 1] ?? null;
        masterBar.nextMasterBar = score.masterBars[index + 1] ?? null;
    });
}
/** Rewires one staff's bars' indexes and previous/next chain after the list changed. */
function relinkBars(staff) {
    staff.bars.forEach((bar, index) => {
        bar.index = index;
        bar.previousBar = staff.bars[index - 1] ?? null;
        bar.nextBar = staff.bars[index + 1] ?? null;
    });
}
function checkBarIndex(score, index) {
    if (!Number.isInteger(index) || index < 0 || index >= score.masterBars.length) {
        throw new RangeError(`bar ${index} is outside the ${score.masterBars.length} bars of the score`);
    }
}
/** Like `checkBarIndex`, but one past the end is allowed, as inserting after the last bar is. */
function checkBarSlot(score, index) {
    if (!Number.isInteger(index) || index < 0 || index > score.masterBars.length) {
        throw new RangeError(`bar ${index} is outside the ${score.masterBars.length} bars of the score`);
    }
}
function checkBeatIndex(voice, index) {
    if (!Number.isInteger(index) || index < 0 || index > voice.beats.length) {
        throw new RangeError(`beat ${index} is outside the ${voice.beats.length} beats of the voice`);
    }
}
