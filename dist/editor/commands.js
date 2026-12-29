/**
 * The editor's commands over alphaTab's score model: notes, techniques, beat
 * properties, rests and bars. A command checks its target against the score it is
 * applied to, so a note or beat that an earlier edit took out is refused.
 */
import { model, Settings } from "@coderline/alphatab";
import { articulationOf } from "./rows.js";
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
/** The command that hits a drum piece on a beat. */
export function addHit(beat, articulation) {
    return {
        label: `hit ${articulation.elementType}`,
        apply(score) {
            checkBeat(score, beat);
            const note = new model.Note();
            note.percussionArticulation = beat.voice.bar.staff.track.getOrRegisterPercussionArticulation(articulation);
            beat.notes.push(note);
            beat.isEmpty = false;
        },
    };
}
/**
 * The command that moves a note to a beat of the same staff and, on a stringed
 * staff, to a string there. It keeps its fret and takes the place of a note
 * already on that string, or playing the same drum piece. Its ties, slides and
 * slurs do not move with it.
 */
export function moveNote(note, beat, string = note.string) {
    return {
        label: "move note",
        apply(score) {
            checkNote(score, note);
            checkBeat(score, beat);
            if (beat.voice.bar.staff !== note.beat.voice.bar.staff)
                throw new Error("a note stays on its staff");
            if (beat === note.beat && Object.is(string, note.string))
                return;
            const sameRow = note.isStringed
                ? (held) => held.string === string
                : (held) => articulationOf(held) === articulationOf(note);
            unlink(note);
            note.beat.notes.splice(note.index, 1);
            note.string = string;
            const kept = beat.notes.filter((held) => held !== note && !sameRow(held));
            beat.notes = [...kept, note];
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
            retune(note);
        },
    };
}
/**
 * The command that puts a fret on a string of a beat, as typing a digit in tab does:
 * a new note, or the note already there on that fret. A tied note stops being tied
 * and a dead note stops being dead, as it now has a fret of its own. `string` counts
 * as alphaTab's model does: 1 is the lowest.
 */
export function writeFret(beat, string, fret) {
    return {
        label: `fret ${fret} on string ${string}`,
        apply(score) {
            checkBeat(score, beat);
            beat.isEmpty = false;
            const note = beat.notes.find((held) => held.string === string);
            if (!note) {
                const added = new model.Note();
                added.string = string;
                added.fret = fret;
                beat.notes.push(added);
                return;
            }
            untie(note);
            note.fret = fret;
            note.isDead = false;
            retune(note);
        },
    };
}
/** The command that makes a beat a rest. */
export function clearNotes(beat) {
    return {
        label: "rest",
        apply(score) {
            checkBeat(score, beat);
            beat.isEmpty = false;
            beat.notes = [];
        },
    };
}
/**
 * The command that marks a note as hammering on (or pulling off) to the next note
 * on its string, or takes the mark off. With no next note the mark does not hold.
 */
export function setHammerPull(note, on) {
    return noteCommand(note, on, "hammer-on", () => {
        note.isHammerPullOrigin = on;
    });
}
/**
 * The command that slides a note to the next one on its string, without picking
 * it again, or takes its slide out off. With no next note the slide does not hold.
 */
export function setSlide(note, on) {
    return noteCommand(note, on, "slide", () => {
        note.slideOutType = on ? model.SlideOutType.Legato : model.SlideOutType.None;
        note.slideTarget = null;
    });
}
/** The command that bends a note up a full step, or takes its bend off. */
export function setBend(note, on) {
    return noteCommand(note, on, "bend", () => {
        note.bendType = on ? model.BendType.Bend : model.BendType.None;
        note.bendPoints = null;
        note.maxBendPoint = null;
        if (!on)
            return;
        // Bend values count quarter tones.
        note.addBendPoint(new model.BendPoint(0, 0));
        note.addBendPoint(new model.BendPoint(model.BendPoint.MaxPosition, 4));
    });
}
/** The command that puts a slight vibrato on a note, or takes its vibrato off. */
export function setVibrato(note, on) {
    return noteCommand(note, on, "vibrato", () => {
        note.vibrato = on ? model.VibratoType.Slight : model.VibratoType.None;
    });
}
/** The command that palm mutes a note, or takes the mute off. */
export function setPalmMute(note, on) {
    return noteCommand(note, on, "palm mute", () => {
        note.isPalmMute = on;
    });
}
/** The command that makes a note a dead (muted, pitchless) note, or takes that off. */
export function setDead(note, on) {
    return noteCommand(note, on, "dead note", () => {
        note.isDead = on;
    });
}
/**
 * The command that ties a note to the one before it on its string, or takes the
 * tie off. A tied note takes that note's fret. With no note before, the tie does
 * not hold.
 */
export function setTie(note, on) {
    return noteCommand(note, on, "tie", () => {
        if (on)
            note.isTieDestination = true;
        else
            untie(note);
    });
}
/** The command that makes a note a natural harmonic, or takes its harmonic off. */
export function setHarmonic(note, on) {
    return noteCommand(note, on, "harmonic", () => {
        note.harmonicType = on ? model.HarmonicType.Natural : model.HarmonicType.None;
        note.harmonicValue = 0;
        retune(note);
    });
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
            beat.isEmpty = false;
            beat.duration = duration;
        },
    };
}
/** The command that sets how many dots a beat has: 0, 1 or 2. */
export function setDots(beat, dots) {
    return {
        label: dots === 0 ? "no dot" : dots === 1 ? "dotted" : "double dotted",
        apply(score) {
            checkBeat(score, beat);
            beat.isEmpty = false;
            beat.dots = dots;
        },
    };
}
/** The command that puts a beat in a tuplet (3 in the time of 2 is a triplet), or takes it out with null. */
export function setTuplet(beat, tuplet) {
    return {
        label: tuplet ? `tuplet ${tuplet.numerator} in ${tuplet.denominator}` : "no tuplet",
        apply(score) {
            checkBeat(score, beat);
            beat.isEmpty = false;
            beat.tupletNumerator = tuplet?.numerator ?? -1;
            beat.tupletDenominator = tuplet?.denominator ?? -1;
        },
    };
}
/** Takes a copy of a bar, for {@link pasteBar}. */
export function copyBar(bar) {
    const { staff, masterBar } = bar;
    return {
        score: model.JsonConverter.scoreToJsObject(staff.track.score),
        track: staff.track.index,
        staff: staff.index,
        bar: bar.index,
        timeSignature: { numerator: masterBar.timeSignatureNumerator, denominator: masterBar.timeSignatureDenominator },
    };
}
/**
 * The command that inserts a bar at `index`, as {@link insertBar} does, with a
 * copied bar's time signature and, on `staff`, its beats. Other staves get a rest.
 */
export function pasteBar(staff, index, copy) {
    return {
        label: "paste bar",
        apply(score) {
            if (staff.track.score !== score)
                throw new Error("the staff is not in the score");
            const read = model.JsonConverter.jsObjectToScore(copy.score, new Settings());
            const from = read.tracks[copy.track].staves[copy.staff].bars[copy.bar];
            const { numerator, denominator } = copy.timeSignature;
            const near = score.masterBars[Math.max(index - 1, 0)];
            const same = near.timeSignatureNumerator === numerator && near.timeSignatureDenominator === denominator;
            insertBar(index, same ? undefined : copy.timeSignature).apply(score);
            const bar = staff.bars[index];
            from.voices.forEach((source, i) => {
                for (const note of source.beats.flatMap((beat) => beat.notes)) {
                    if (!note.isPercussion)
                        continue;
                    // The track's list can have changed since the copy, so the note names its piece again.
                    const articulation = read.tracks[copy.track].percussionArticulations[note.percussionArticulation];
                    if (articulation)
                        note.percussionArticulation = staff.track.getOrRegisterPercussionArticulation(articulation);
                }
                const voice = bar.voices[i] ?? new model.Voice();
                bar.voices[i] = voice;
                voice.beats = source.beats;
            });
        },
    };
}
/**
 * The command that replaces the first voice of the bar at `index` of `staff`
 * with a copied bar's, as accepting a bar of a take's draft does. The bar keeps
 * its time signature, which must be the copy's, its other voices, and its
 * automations (the track's instrument and mix changes): none of the copy's come
 * with it. Chord names do. A note tied from the bar before is struck where that
 * bar no longer ends on it. The score's next bar begins on a tie only where the
 * copied score ties into its own next bar and the written bar ends on the note.
 */
export function writeBar(staff, index, copy) {
    return {
        label: "write bar",
        apply(score) {
            if (staff.track.score !== score)
                throw new Error("the staff is not in the score");
            checkIndex("bar", index, score.masterBars.length - 1);
            const { numerator, denominator } = copy.timeSignature;
            const master = score.masterBars[index];
            if (master.timeSignatureNumerator !== numerator || master.timeSignatureDenominator !== denominator)
                throw new Error("the bar has another time signature");
            const read = model.JsonConverter.jsObjectToScore(copy.score, new Settings());
            const from = read.tracks[copy.track].staves[copy.staff];
            const bar = staff.bars[index];
            const voice = bar.voices[0];
            const source = from.bars[copy.bar].voices[0];
            for (const beat of source.beats) {
                const chord = beat.chordId === null ? undefined : from.chords?.get(beat.chordId);
                if (chord)
                    beat.chordId = adoptChord(staff, chord);
                beat.automations = [];
            }
            for (const { automations, playbackStart } of voice.beats) {
                if (automations.length === 0)
                    continue;
                const at = source.beats.findLast((beat) => beat.playbackStart <= playbackStart) ?? source.beats[0];
                at.automations = [...at.automations, ...automations];
            }
            voice.beats = source.beats;
            const before = staff.bars[index - 1]?.voices[0].beats.at(-1)?.notes ?? [];
            for (const note of voice.beats[0].notes) {
                if (note.isTieDestination && !before.some((n) => n.string === note.string && n.fret === note.fret))
                    note.isTieDestination = false;
            }
            const tied = from.bars[copy.bar + 1]?.voices[0].beats[0].notes.filter((n) => n.isTieDestination) ?? [];
            const next = staff.bars[index + 1]?.voices[0].beats[0].notes ?? [];
            const last = voice.beats.at(-1).notes;
            const holds = (notes, { string, fret }) => notes.some((n) => n.string === string && n.fret === fret);
            for (const note of next)
                note.isTieDestination = holds(tied, note) && holds(last, note);
        },
    };
}
/** The id of the staff's chord of this name, adding `chord` to the staff when it has none. */
function adoptChord(staff, chord) {
    const known = [...(staff.chords ?? [])].find(([, held]) => held.name === chord.name);
    if (known)
        return known[0];
    let id = chord.name;
    for (let n = 2; staff.hasChord(id); n++)
        id = `${chord.name} ${n}`;
    staff.addChord(id, chord);
    return id;
}
/**
 * The command that inserts a rest at `index` in a voice's beats, as a pick from a
 * rest palette does. Its length is a note value, or a whole rhythm.
 */
export function insertRest(voice, index, length) {
    const rhythm = typeof length === "number" ? { duration: length } : rhythmOf(length);
    return {
        label: "add rest",
        apply(score) {
            if (!holdsVoice(score, voice))
                throw new Error("the voice is not in the score");
            checkIndex("beat", index, voice.beats.length);
            const rest = new model.Beat();
            Object.assign(rest, rhythm);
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
 * The command that adds a bar after the last one, as {@link insertBar} does, with
 * a rest as long as `rhythm` in the first voice of `staff`: the next beat to write
 * over when entry runs past the end of the score.
 */
export function appendBar(staff, rhythm) {
    const length = rhythmOf(rhythm);
    return {
        label: "add bar",
        apply(score) {
            if (staff.track.score !== score)
                throw new Error("the staff is not in the score");
            insertBar(score.masterBars.length).apply(score);
            Object.assign(staff.bars.at(-1).voices[0].beats[0], length);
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
function rhythmOf({ duration, dots, tupletNumerator, tupletDenominator }) {
    return { duration, dots, tupletNumerator, tupletDenominator };
}
/** A command that turns one mark of a note on or off. */
function noteCommand(note, on, mark, change) {
    return {
        label: on ? mark : `no ${mark}`,
        apply(score) {
            checkNote(score, note);
            change();
        },
    };
}
/** Takes a note's tie off, at both ends. */
function untie(note) {
    if (note.tieOrigin)
        note.tieOrigin.tieDestination = null;
    note.tieOrigin = null;
    note.isTieDestination = false;
}
/**
 * Frees a note from the notes it is tied, slid and slurred with, at both ends.
 * The marks a person wrote stay, so `finish` joins a note again where one still
 * can: a tie or a slide to another note on the same string.
 */
function unlink(note) {
    untie(note);
    if (note.tieDestination)
        note.tieDestination.tieOrigin = null;
    if (note.slideOrigin)
        note.slideOrigin.slideTarget = null;
    note.slideTarget = null;
    if (note.slurOrigin)
        note.slurOrigin.slurDestination = null;
    if (note.slurDestination) {
        note.slurDestination.slurOrigin = null;
        note.slurDestination.isSlurDestination = false;
    }
    note.slurOrigin = null;
    note.slurDestination = null;
    note.isSlurDestination = false;
}
/** Gives a natural harmonic the node of its fret, which alphaTab works out only when it reads a file. */
function retune(note) {
    if (note.harmonicType === model.HarmonicType.Natural)
        note.harmonicValue = harmonicNode(note.fret);
}
/** The harmonic a fret sounds when touched there, as alphaTex reads `nh`. alphaTab does not export its table. */
function harmonicNode(fret) {
    if (fret === 2)
        return 2.4;
    if (fret === 3)
        return 3.2;
    if (fret === 8)
        return 8.2;
    if (fret === 10)
        return 9.6;
    if (fret === 14 || fret === 15)
        return 14.7;
    if (fret === 21 || fret === 22)
        return 21.7;
    return [4, 5, 7, 9, 12, 16, 17, 19, 24].includes(fret) ? fret : 12;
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
