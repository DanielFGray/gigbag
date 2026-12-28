/**
 * The editor's first commands, over alphaTab's score model: notes, beat
 * properties, rests and bars. A command checks its target against the score it is
 * applied to, so a note or beat that an earlier edit took out is refused.
 */
import { model } from "@coderline/alphatab";
import { holdsBeat, holdsNote, holdsVoice, isPlaced } from "./settle.js";
/** The command that puts a built note into a beat: tab and drum entry over a chosen beat. */
export function addNote(beat, note) {
    return {
        label: noteLabel(note),
        apply(score) {
            checkBeat(score, beat);
            if (isPlaced(note))
                throw new Error("the note already belongs to a beat");
            beat.notes.push(note);
            // A voice with nothing in it holds one beat marked empty, which alphaTab does not draw or play.
            beat.isEmpty = false;
        },
    };
}
/** The command that takes a note out of its beat. A beat left without notes is a rest. */
export function removeNote(note) {
    return {
        label: `remove ${noteLabel(note)}`,
        apply(score) {
            checkNote(score, note);
            note.beat.notes.splice(note.index, 1);
        },
    };
}
/** The command that puts a note on a fret. Fret 0 is the nut. A tied note has the fret of the note it holds on. */
export function setFret(note, fret) {
    return {
        label: `fret ${fret}`,
        apply(score) {
            checkNote(score, note);
            if (note.isTieDestination)
                throw new Error("a tied note keeps the fret of the note it is tied to");
            note.fret = fret;
        },
    };
}
/** The command that marks a note as a ghost note, or takes the mark off. */
export function setGhost(note, ghost) {
    return {
        label: ghost ? "ghost note" : "no ghost note",
        apply(score) {
            checkNote(score, note);
            note.isGhost = ghost;
        },
    };
}
/** The command that sets a note's accentuation. */
export function setAccent(note, accent) {
    return {
        label: `accent ${model.AccentuationType[accent].toLowerCase()}`,
        apply(score) {
            checkNote(score, note);
            note.accentuated = accent;
        },
    };
}
/** The command that sets a beat's dynamics, and so its notes'. */
export function setDynamics(beat, dynamics) {
    return {
        label: `dynamics ${model.DynamicValue[dynamics].toLowerCase()}`,
        apply(score) {
            checkBeat(score, beat);
            beat.dynamics = dynamics;
        },
    };
}
/** The command that sets a beat's note length. */
export function setDuration(beat, duration) {
    return {
        label: `beat length ${model.Duration[duration].toLowerCase()}`,
        apply(score) {
            checkBeat(score, beat);
            beat.duration = duration;
        },
    };
}
/** The command that inserts a rest at `index` in a voice's beats, as a pick from a rest palette does. */
export function insertRest(voice, index, duration) {
    return {
        label: "add rest",
        apply(score) {
            if (!holdsVoice(score, voice))
                throw new Error("the voice is not in the score");
            checkIndex("beat", index, voice.beats.length);
            const rest = new model.Beat();
            rest.duration = duration;
            voice.beats.splice(index, 0, rest);
        },
    };
}
/**
 * The command that removes a beat. A voice always has a beat, as alphaTab needs
 * one, so taking the only one out leaves the voice as a new bar has it.
 */
export function removeBeat(beat) {
    return {
        label: "remove beat",
        apply(score) {
            checkBeat(score, beat);
            const { voice } = beat;
            if (voice.beats.length > 1)
                voice.beats.splice(beat.index, 1);
            else if (!beat.isEmpty && !beat.isFullBarRest)
                voice.beats = [blankBeat(voice.index)];
        },
    };
}
/**
 * The command that inserts an empty bar before the bar at `index`, or after the
 * last bar when `index` is the bar count. The bar takes its time signature (unless
 * one is given), triplet feel, clef and key from the bar before it, or from the bar
 * after it at the start of the song. It gets a full-bar rest in the first voice,
 * and as many voices as that bar has. A bar inserted at the start takes over the
 * song's starting tempo and instruments.
 */
export function insertBar(index, timeSignature) {
    return {
        label: "insert bar",
        apply(score) {
            checkIndex("bar", index, score.masterBars.length);
            const neighbour = Math.max(index - 1, 0);
            const near = score.masterBars[neighbour];
            const masterBar = new model.MasterBar();
            if (near) {
                masterBar.timeSignatureNumerator = near.timeSignatureNumerator;
                masterBar.timeSignatureDenominator = near.timeSignatureDenominator;
                masterBar.timeSignatureCommon = near.timeSignatureCommon;
                masterBar.tripletFeel = near.tripletFeel;
            }
            if (timeSignature) {
                masterBar.timeSignatureNumerator = timeSignature.numerator;
                masterBar.timeSignatureDenominator = timeSignature.denominator;
                masterBar.timeSignatureCommon = false;
            }
            score.masterBars.splice(index, 0, masterBar);
            for (const track of score.tracks) {
                for (const staff of track.staves)
                    staff.bars.splice(index, 0, blankBar(staff.bars[neighbour]));
            }
            if (index === 0 && near) {
                const atStart = near.tempoAutomations.filter((tempo) => tempo.ratioPosition === 0);
                masterBar.tempoAutomations = atStart;
                near.tempoAutomations = near.tempoAutomations.filter((tempo) => !atStart.includes(tempo));
                for (const track of score.tracks)
                    moveInstrument(beatsOfBar(track, 1).slice(0, 1), beatsOfBar(track, 0)[0]);
            }
        },
    };
}
/**
 * The command that removes the bar at `index` from every track. When that is the
 * first bar, the next one starts the song at the tempo and with the instruments
 * the removed bar led into it with.
 */
export function removeBar(index) {
    return {
        label: "remove bar",
        apply(score) {
            checkIndex("bar", index, score.masterBars.length - 1);
            if (score.masterBars.length === 1)
                throw new RangeError("the last bar of the score cannot be removed");
            if (index === 0) {
                const [first, next] = score.masterBars;
                const tempo = first.tempoAutomations.at(-1);
                if (tempo && !next.tempoAutomations.some((own) => own.ratioPosition === 0)) {
                    tempo.ratioPosition = 0;
                    next.tempoAutomations = [tempo, ...next.tempoAutomations];
                }
                for (const track of score.tracks)
                    moveInstrument(beatsOfBar(track, 0), beatsOfBar(track, 1)[0]);
            }
            score.masterBars.splice(index, 1);
            for (const track of score.tracks)
                for (const staff of track.staves)
                    staff.bars.splice(index, 1);
        },
    };
}
/** A bar with nothing in it, in the clef and key of the one it goes next to. */
function blankBar(near) {
    const bar = new model.Bar();
    if (near) {
        bar.clef = near.clef;
        bar.clefOttava = near.clefOttava;
        bar.keySignature = near.keySignature;
        bar.keySignatureType = near.keySignatureType;
    }
    for (let index = 0; index < (near?.voices.length ?? 1); index++) {
        const voice = new model.Voice();
        voice.beats.push(blankBeat(index));
        bar.voices.push(voice);
    }
    return bar;
}
/** The one beat of a voice with nothing in it: a full-bar rest in the first voice, nothing drawn in the others. */
function blankBeat(voiceIndex) {
    const beat = new model.Beat();
    if (voiceIndex === 0)
        beat.duration = model.Duration.Whole;
    else
        beat.isEmpty = true;
    return beat;
}
/** The beats alphaTab reads a track's starting instrument from, when their bar is the first. */
function beatsOfBar(track, bar) {
    return track.staves[0]?.bars[bar]?.voices[0]?.beats ?? [];
}
/** Moves the last instrument change of some beats to another beat, unless that one has its own. */
function moveInstrument(from, to) {
    const source = from.findLast((beat) => beat.getAutomation(model.AutomationType.Instrument));
    const instrument = source?.getAutomation(model.AutomationType.Instrument);
    if (!source || !instrument || !to || to.getAutomation(model.AutomationType.Instrument))
        return;
    source.automations = source.automations.filter((automation) => automation !== instrument);
    to.automations = [instrument, ...to.automations];
}
/** A note as the undo list names it: its fret on a stringed staff, just "note" elsewhere. */
function noteLabel(note) {
    return note.isStringed ? `fret ${note.fret} on string ${note.string}` : "note";
}
function checkNote(score, note) {
    if (!holdsNote(score, note))
        throw new Error("the note is not in the score");
}
function checkBeat(score, beat) {
    if (!holdsBeat(score, beat))
        throw new Error("the beat is not in the score");
}
function checkIndex(what, index, last) {
    if (!Number.isInteger(index) || index < 0 || index > last) {
        throw new RangeError(`${what} ${index} is outside 0 to ${last}`);
    }
}
