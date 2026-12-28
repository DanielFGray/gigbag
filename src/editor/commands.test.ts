import { describe, expect, test } from "bun:test"
import { importer, model, Settings } from "@coderline/alphatab"
import { readingOf, scoreOf, stateOf } from "../../test/score.ts"
import type { ScoreCommand } from "./change.ts"
import {
  addNote,
  appendBar,
  clearNotes,
  insertBar,
  insertRest,
  removeBar,
  removeBeat,
  removeNote,
  setAccent,
  setBend,
  setDead,
  setDots,
  setDuration,
  setDynamics,
  setFret,
  setGhost,
  setHammerPull,
  setHarmonic,
  setPalmMute,
  setSlide,
  setTie,
  setTuplet,
  setVibrato,
  writeFret,
} from "./commands.ts"
import { ScoreEditor } from "./editor.ts"

function voiceOf(score: model.Score, bar: number, voice = 0): model.Voice {
  return score.tracks[0]!.staves[0]!.bars[bar]!.voices[voice]!
}

function beatOf(score: model.Score, bar: number, beat: number, voice = 0): model.Beat {
  return voiceOf(score, bar, voice).beats[beat]!
}

function noteOf(score: model.Score, bar: number, beat: number, note = 0): model.Note {
  return beatOf(score, bar, beat).notes[note]!
}

/** A note on a string as alphaTex numbers it, 1 the highest. The model counts from the lowest. */
function fretted(string: number, fret: number): model.Note {
  const note = new model.Note()
  note.string = 7 - string
  note.fret = fret
  return note
}

/** A drum hit as the second of a beat, which alphaTex files under string 2. */
function hit(articulation: number): model.Note {
  const note = new model.Note()
  note.string = 7 - 2
  note.percussionArticulation = articulation
  return note
}

/** The links of the score's beats, notes and pedal markers that lead to one not in the score. */
function strayLinks(score: model.Score): ReadonlyArray<string> {
  const bars = score.tracks.flatMap((track) => track.staves.flatMap((staff) => staff.bars))
  const beats = bars.flatMap((bar) => bar.voices.flatMap((voice) => voice.beats))
  const markers = bars.flatMap((bar) => bar.sustainPedals)
  const held = new Set<object>([...beats, ...beats.flatMap((beat) => beat.notes), ...markers])
  const isLinkable = (to: unknown): to is object =>
    to instanceof model.Beat || to instanceof model.Note || to instanceof model.SustainPedalMarker
  return [...held].flatMap((from) =>
    Object.entries(from).flatMap(([key, to]) => (isLinkable(to) && !held.has(to) ? [key] : [])),
  )
}

interface Edit {
  readonly name: string
  readonly song: string
  readonly command: (score: model.Score) => ScoreCommand
  /** The song as it is written with the edit made. */
  readonly edited: string
}

const { FF } = model.DynamicValue
const { Eighth, Quarter, Half } = model.Duration

const EDITS: ReadonlyArray<Edit> = [
  {
    name: "addNote puts a note on another string",
    song: "3.3.4 5.3.4",
    command: (score) => addNote(beatOf(score, 0, 0), fretted(2, 1)),
    edited: "(3.3 1.2).4 5.3.4",
  },
  {
    name: "addNote on a rest makes it a note",
    song: "r.4 5.3.4",
    command: (score) => addNote(beatOf(score, 0, 0), fretted(2, 1)),
    edited: "1.2.4 5.3.4",
  },
  {
    name: "addNote in a voice with nothing in it is drawn and played",
    song: "\\voice 3.3.1 | 5.3.1 \\voice 1.6.1 |",
    command: (score) => addNote(beatOf(score, 1, 0, 1), fretted(6, 3)),
    edited: "\\voice 3.3.1 | 5.3.1 \\voice 1.6.1 | 3.6.4",
  },
  {
    name: "writeFret in a voice with nothing in it is drawn",
    song: "\\voice 3.3.1 | 5.3.1 \\voice 1.6.1 |",
    command: (score) => writeFret(beatOf(score, 1, 0, 1), 1, 3),
    edited: "\\voice 3.3.1 | 5.3.1 \\voice 1.6.1 | 3.6.4",
  },
  {
    name: "clearNotes in a voice with nothing in it is drawn",
    song: "\\voice 3.3.1 | 5.3.1 \\voice 1.6.1 |",
    command: (score) => clearNotes(beatOf(score, 1, 0, 1)),
    edited: "\\voice 3.3.1 | 5.3.1 \\voice 1.6.1 | r.4",
  },
  {
    name: "setDuration in a voice with nothing in it is drawn",
    song: "\\voice 3.3.1 | 5.3.1 \\voice 1.6.1 |",
    command: (score) => setDuration(beatOf(score, 1, 0, 1), Half),
    edited: "\\voice 3.3.1 | 5.3.1 \\voice 1.6.1 | r.2",
  },
  {
    name: "setDots in a voice with nothing in it is drawn",
    song: "\\voice 3.3.1 | 5.3.1 \\voice 1.6.1 |",
    command: (score) => setDots(beatOf(score, 1, 0, 1), 1),
    edited: "\\voice 3.3.1 | 5.3.1 \\voice 1.6.1 | r.4{d}",
  },
  {
    name: "setTuplet in a voice with nothing in it is drawn",
    song: "\\voice 3.3.1 | 5.3.1 \\voice 1.6.1 |",
    command: (score) => setTuplet(beatOf(score, 1, 0, 1), { numerator: 3, denominator: 2 }),
    edited: "\\voice 3.3.1 | 5.3.1 \\voice 1.6.1 | r.4{tu 3}",
  },
  {
    name: "addNote puts a drum hit on a beat",
    song: "\\articulation K 36 \\articulation S 38 \\instrument percussion K.4 S.4",
    command: (score) => addNote(beatOf(score, 0, 0), hit(noteOf(score, 0, 1).percussionArticulation)),
    edited: "\\articulation K 36 \\articulation S 38 \\instrument percussion (K S).4 S.4",
  },
  {
    name: "addNote between the ends of a hammer-on becomes its target",
    song: "3.3{h}.4 r.4 7.3.4",
    command: (score) => addNote(beatOf(score, 0, 1), fretted(3, 5)),
    edited: "3.3{h}.4 5.3.4 7.3.4",
  },
  {
    name: "addNote between the ends of a slide becomes its target",
    song: "3.3{sl}.4 r.4 7.3.4",
    command: (score) => addNote(beatOf(score, 0, 1), fretted(3, 5)),
    edited: "3.3{sl}.4 5.3.4 7.3.4",
  },
  {
    name: "addNote between the ends of a tie becomes its origin",
    song: "3.3.4 r.4 -.3.4",
    command: (score) => addNote(beatOf(score, 0, 1), fretted(3, 5)),
    edited: "3.3.4 5.3.4 -.3.4",
  },
  {
    name: "removeNote keeps the other notes of a chord",
    song: "(3.3 5.4 7.5).4",
    command: (score) => removeNote(noteOf(score, 0, 0)),
    edited: "(5.4 7.5).4",
  },
  {
    name: "removeNote of a lone note leaves a rest",
    song: "3.3.4 5.3.4",
    command: (score) => removeNote(noteOf(score, 0, 0)),
    edited: "r.4 5.3.4",
  },
  {
    name: "removeNote of a tie's origin leaves the tied note on its own",
    song: "3.3.4 -.3.4 5.2.4",
    command: (score) => removeNote(noteOf(score, 0, 0)),
    edited: "r.4 3.3.4 5.2.4",
  },
  {
    name: "removeNote of a slide's target ends the slide",
    song: "3.3{ss}.4 5.3.4 1.2.4",
    command: (score) => removeNote(noteOf(score, 0, 1)),
    edited: "3.3.4 r.4 1.2.4",
  },
  {
    name: "removeNote of a slur's origin ends the slur",
    song: "3.3{slur A}.4 5.2{slur A}.4",
    command: (score) => removeNote(noteOf(score, 0, 0)),
    edited: "r.4 5.2.4",
  },
  {
    name: "removeNote of a slur's target ends the slur",
    song: "3.3{slur A}.4 5.2{slur A}.4",
    command: (score) => removeNote(noteOf(score, 0, 1)),
    edited: "3.3.4 r.4",
  },
  {
    name: "removeNote of a pitched tie's origin leaves the tied note on its own",
    song: "\\staff {score} C4.4 C4{t}.4",
    command: (score) => removeNote(noteOf(score, 0, 0)),
    edited: "\\staff {score} r.4 C4.4",
  },
  {
    name: "setFret moves the notes tied to it too",
    song: "3.3.4 -.3.4 -.3.4",
    command: (score) => setFret(noteOf(score, 0, 0), 8),
    edited: "8.3.4 -.3.4 -.3.4",
  },
  {
    name: "setGhost marks a note",
    song: "3.3.4 5.3.4",
    command: (score) => setGhost(noteOf(score, 0, 0), true),
    edited: "3.3{g}.4 5.3.4",
  },
  {
    name: "setGhost takes the mark off",
    song: "3.3{g}.4 5.3.4",
    command: (score) => setGhost(noteOf(score, 0, 0), false),
    edited: "3.3.4 5.3.4",
  },
  {
    name: "setAccent sets an accent",
    song: "3.3.4 5.3.4",
    command: (score) => setAccent(noteOf(score, 0, 0), model.AccentuationType.Heavy),
    edited: "3.3{hac}.4 5.3.4",
  },
  {
    name: "setDynamics sets how loud a beat's notes play",
    song: "(3.3 5.4).4 5.3.4",
    command: (score) => setDynamics(beatOf(score, 0, 0), FF),
    edited: "(3.3 5.4).4{dy ff} 5.3.4{dy f}",
  },
  {
    name: "setDuration moves the beats after it",
    song: "3.3.4 5.3.4 | 7.3.1",
    command: (score) => setDuration(beatOf(score, 0, 0), Eighth),
    edited: "3.3.8 5.3.4 | 7.3.1",
  },
  {
    name: "setDuration takes a later beat's fermata along, and the next beat gets none",
    song: "3.3.4 5.3.4{fermata medium 1} 7.3.4 8.3.4",
    command: (score) => setDuration(beatOf(score, 0, 0), Eighth),
    edited: "3.3.8 5.3.4{fermata medium 1} 7.3.4 8.3.4",
  },
  {
    name: "setDuration takes a fermata along in its own track only, and the other track's beat there loses it",
    song: '\\track "A" 3.3.4 5.3.4{fermata medium 1} 7.3.4 \\track "B" 3.3.4 5.3.4 7.3.4',
    command: (score) => setDuration(beatOf(score, 0, 0), Eighth),
    edited: '\\track "A" 3.3.8 5.3.4{fermata medium 1} 7.3.4 \\track "B" 3.3.4 5.3.4 7.3.4',
  },
  {
    name: "setDuration in a track that only shows another track's fermata leaves the fermata where it is",
    song: '\\track "A" 3.3.4 5.3.4{fermata medium 1} 7.3.4 \\track "B" 3.3.4 5.3.4 7.3.4',
    command: (score) => setDuration(score.tracks[1]!.staves[0]!.bars[0]!.voices[0]!.beats[0]!, Eighth),
    edited: '\\track "A" 3.3.4 5.3.4{fermata medium 1} 7.3.4 \\track "B" 3.3.8 5.3.4 7.3.4',
  },
  {
    name: "insertRest puts a rest between beats",
    song: "3.3.4 5.3.4",
    command: (score) => insertRest(voiceOf(score, 0), 1, Eighth),
    edited: "3.3.4 r.8 5.3.4",
  },
  {
    name: "insertRest before a beat with a fermata leaves the fermata on that beat",
    song: "3.3.4 5.3.4{fermata medium 1} 7.3.4",
    command: (score) => insertRest(voiceOf(score, 0), 1, Quarter),
    edited: "3.3.4 r.4 5.3.4{fermata medium 1} 7.3.4",
  },
  {
    name: "removeBeat takes the hammer-on off a note whose target went",
    song: "3.3{h}.4 5.3.4 | 1.1.1",
    command: (score) => removeBeat(beatOf(score, 0, 1)),
    edited: "3.3.4 | 1.1.1",
  },
  {
    name: "removeBeat takes the beat's fermata with it",
    song: "3.3.4 5.3.4{fermata medium 1} 7.3.4",
    command: (score) => removeBeat(beatOf(score, 0, 1)),
    edited: "3.3.4 7.3.4",
  },
  {
    name: "removeBeat of a bar's only beat leaves a full-bar rest",
    song: "3.3.4 | 5.3.4 | 1.1.1",
    command: (score) => removeBeat(beatOf(score, 1, 0)),
    edited: "3.3.4 | r.1 | 1.1.1",
  },
  {
    name: "insertBar takes the meter, feel, clef and key of the bar before it",
    song: "\\ts (3 4) \\tf triplet8th \\ks d \\clef f4 3.3.4 | \\ts (4 4) \\tf none \\ks c \\clef g2 5.3.4",
    command: () => insertBar(1),
    edited: "\\ts (3 4) \\tf triplet8th \\ks d \\clef f4 3.3.4 | r.1 | \\ts (4 4) \\tf none \\ks c \\clef g2 5.3.4",
  },
  {
    name: "insertBar takes the meter it is given",
    song: "3.3.1 | 5.3.1",
    command: () => insertBar(1, { numerator: 7, denominator: 8 }),
    edited: "3.3.1 | \\ts (7 8) r.1 | \\ts (4 4) 5.3.1",
  },
  {
    name: "insertBar at the end adds a bar to every track",
    song: '\\track "A" 3.3.1 \\track "B" 5.3.1',
    command: () => insertBar(1),
    edited: '\\track "A" 3.3.1 | r.1 \\track "B" 5.3.1 | r.1',
  },
  {
    name: "insertBar at the start keeps the song's tempo, meter and instrument",
    song: "\\tempo 87 \\instrument 30 \\ts (3 4) 3.3.4 | \\tempo 100 5.3.4",
    command: () => insertBar(0),
    edited: "\\tempo 87 \\instrument 30 \\ts (3 4) r.1 | 3.3.4 | \\tempo 100 5.3.4",
  },
  {
    name: "insertBar inside a repeat is repeated",
    song: "\\ro 3.3.1 | \\rc 2 5.3.1 | 7.3.1",
    command: () => insertBar(1),
    edited: "\\ro 3.3.1 | r.1 | \\rc 2 5.3.1 | 7.3.1",
  },
  {
    name: "removeBar takes the hammer-on off a note whose target went",
    song: "3.3.4 3.3{h}.4 | 5.3.1 | r.1 | r.1 | r.1 | 1.1.1",
    command: () => removeBar(1),
    edited: "3.3.4 3.3.4 | r.1 | r.1 | r.1 | 1.1.1",
  },
  {
    name: "removeBar at the start keeps the tempo and instrument the next bar plays with",
    song: "\\tempo 87 3.3.4 5.3.4{instrument 30} | 5.3.1 | \\tempo 100 7.3.1",
    command: () => removeBar(0),
    edited: "\\tempo 87 5.3.1{instrument 30} | \\tempo 100 7.3.1",
  },
  {
    name: "removeBar at the start keeps the tempo the removed bar changed to",
    song: '\\tempo 87 \\tempo (100 "" 0.5) 3.3.2 5.3.2 | 7.3.1',
    command: () => removeBar(0),
    edited: "\\tempo 100 7.3.1",
  },
  {
    name: "removeBar at the start lets the next bar's own tempo stand",
    song: "\\tempo 87 3.3.1 | \\tempo 100 7.3.1",
    command: () => removeBar(0),
    edited: "\\tempo 100 7.3.1",
  },
  {
    name: "removeBar at the end takes it from every track",
    song: '\\track "A" 3.3.1 | 3.4.1 \\track "B" 5.3.1 | 5.4.1',
    command: () => removeBar(1),
    edited: '\\track "A" 3.3.1 \\track "B" 5.3.1',
  },
  {
    name: "writeFret puts a new note on an empty string",
    song: "3.3.4 5.3.4",
    command: (score) => writeFret(beatOf(score, 0, 0), 5, 1),
    edited: "(3.3 1.2).4 5.3.4",
  },
  {
    name: "writeFret changes the fret of the note on the string",
    song: "3.3.4 5.3.4",
    command: (score) => writeFret(beatOf(score, 0, 0), 4, 7),
    edited: "7.3.4 5.3.4",
  },
  {
    name: "writeFret gives a tied note a fret of its own",
    song: "5.3.4 -.3.4",
    command: (score) => writeFret(beatOf(score, 0, 1), 4, 7),
    edited: "5.3.4 7.3.4",
  },
  {
    name: "writeFret brings a dead note back",
    song: "x.3.4 5.3.4",
    command: (score) => writeFret(beatOf(score, 0, 0), 4, 3),
    edited: "3.3.4 5.3.4",
  },
  {
    name: "writeFret moves a natural harmonic to the node of its new fret",
    song: "5.3{nh}.4",
    command: (score) => writeFret(beatOf(score, 0, 0), 4, 10),
    edited: "10.3{nh}.4",
  },
  {
    name: "setFret moves a natural harmonic to the node of its new fret",
    song: "5.3{nh}.4",
    command: (score) => setFret(noteOf(score, 0, 0), 3),
    edited: "3.3{nh}.4",
  },
  {
    name: "clearNotes makes a chord a rest",
    song: "(3.3 5.4).4 5.3.4",
    command: (score) => clearNotes(beatOf(score, 0, 0)),
    edited: "r.4 5.3.4",
  },
  {
    name: "setHammerPull marks a hammer-on",
    song: "3.3.4 5.3.4",
    command: (score) => setHammerPull(noteOf(score, 0, 0), true),
    edited: "3.3{h}.4 5.3.4",
  },
  {
    name: "setHammerPull takes a hammer-on off",
    song: "3.3{h}.4 5.3.4",
    command: (score) => setHammerPull(noteOf(score, 0, 0), false),
    edited: "3.3.4 5.3.4",
  },
  {
    name: "setSlide slides to the next note",
    song: "3.3.4 5.3.4",
    command: (score) => setSlide(noteOf(score, 0, 0), true),
    edited: "3.3{sl}.4 5.3.4",
  },
  {
    name: "setSlide takes a slide off",
    song: "3.3{sl}.4 5.3.4",
    command: (score) => setSlide(noteOf(score, 0, 0), false),
    edited: "3.3.4 5.3.4",
  },
  {
    name: "setBend bends a full step",
    song: "7.3.4",
    command: (score) => setBend(noteOf(score, 0, 0), true),
    edited: "7.3{b (0 4)}.4",
  },
  {
    name: "setBend takes a bend off",
    song: "7.3{b (0 4)}.4",
    command: (score) => setBend(noteOf(score, 0, 0), false),
    edited: "7.3.4",
  },
  {
    name: "setVibrato adds a slight vibrato",
    song: "7.3.4",
    command: (score) => setVibrato(noteOf(score, 0, 0), true),
    edited: "7.3{v}.4",
  },
  {
    name: "setPalmMute mutes a note",
    song: "0.6.4 0.6.4",
    command: (score) => setPalmMute(noteOf(score, 0, 0), true),
    edited: "0.6{pm}.4 0.6.4",
  },
  {
    name: "setDead makes a dead note",
    song: "3.3.4",
    command: (score) => setDead(noteOf(score, 0, 0), true),
    edited: "3.3{x}.4",
  },
  {
    name: "setTie ties a note to the one before",
    song: "5.3.4 7.3.4",
    command: (score) => setTie(noteOf(score, 0, 1), true),
    edited: "5.3.4 -.3.4",
  },
  {
    name: "setTie takes a tie off, and the note keeps the fret",
    song: "5.3.4 -.3.4",
    command: (score) => setTie(noteOf(score, 0, 1), false),
    edited: "5.3.4 5.3.4",
  },
  {
    name: "setHarmonic makes a natural harmonic",
    song: "7.3.4",
    command: (score) => setHarmonic(noteOf(score, 0, 0), true),
    edited: "7.3{nh}.4",
  },
  {
    name: "setHarmonic takes a harmonic off",
    song: "7.3{nh}.4",
    command: (score) => setHarmonic(noteOf(score, 0, 0), false),
    edited: "7.3.4",
  },
  {
    name: "setDots dots a beat",
    song: "3.3.4 5.3.4",
    command: (score) => setDots(beatOf(score, 0, 0), 1),
    edited: "3.3.4{d} 5.3.4",
  },
  {
    name: "setTuplet makes a triplet",
    song: "3.3.8 5.3.8",
    command: (score) => setTuplet(beatOf(score, 0, 0), { numerator: 3, denominator: 2 }),
    edited: "3.3.8{tu 3} 5.3.8",
  },
  {
    name: "setTuplet with null takes a beat out of its tuplet",
    song: "3.3.8{tu 3} 5.3.8",
    command: (score) => setTuplet(beatOf(score, 0, 0), null),
    edited: "3.3.8 5.3.8",
  },
  {
    name: "insertRest takes a whole rhythm",
    song: "3.3.4{d} 5.3.8",
    command: (score) => insertRest(voiceOf(score, 0), 1, beatOf(score, 0, 0)),
    edited: "3.3.4{d} r.4{d} 5.3.8",
  },
  {
    name: "appendBar starts the new bar with a rest of the given length",
    song: "3.3.1",
    command: (score) =>
      appendBar(score.tracks[0]!.staves[0]!, {
        duration: Quarter,
        dots: 0,
        tupletNumerator: -1,
        tupletDenominator: -1,
      }),
    edited: "3.3.1 | r.4",
  },
]

describe("each command makes the score as it would be written, and undo and redo are exact", () => {
  test.each(EDITS.map((edit) => [edit.name, edit] as const))("%s", (_, { song, command, edited }) => {
    const score = scoreOf(song)
    const editor = new ScoreEditor(score)
    const before = stateOf(score)
    editor.do(command(score))
    expect(readingOf(score)).toEqual(readingOf(scoreOf(edited)))
    expect(strayLinks(score)).toEqual([])
    const after = stateOf(score)
    editor.undo()
    expect(stateOf(score)).toEqual(before)
    expect(strayLinks(score)).toEqual([])
    editor.redo()
    expect(stateOf(score)).toEqual(after)
  })
})

/** The links and marks alphaTab works out or takes away, across two tracks, two voices and a repeat. */
const LINKED = `
  \\tempo 87
  \\track "Guitar"
  \\beaming (8 2 2 2 2) \\ro 3.3{h}.8 5.3{h}.8 7.3.8 (5.4 7.5).8 3.3{sl}.8 5.3.8 -.3.8 r.8 |
  \\rc 2 3.3{lr}.4 r.4 7.3.4{fermata medium 1} 5.3{b (0 4 4 0)}.4 |
  \\ts (3 4) \\tempo 120 3.3.8{gr} 5.3.8 7.3.8{tu 3} 5.3{pm}.8{tu 3} 7.3.8{tu 3} 3.3{ss}.4 |
  5.3.4{tbe (0 -4 -4 0)} 1.1.4{instrument 30} (1.1 0.1{x}).4
  \\track "Piano" \\staff {score}
  \\voice \\spd 0 C4{slur A}.4 C4{t}.4 (C4 E4{slur A}).4 r.4 | C5.2 D5.2 | \\spu 0.5 C4.2{d} | C4.2 r.4
  \\voice r.1 | G3.2 A3.2 | r.2{d} | r.2{d}
`

test("undo and redo are exact for every edit of beats, notes and bars at every place of a score full of links", () => {
  const score = scoreOf(LINKED)
  const editor = new ScoreEditor(score)
  const before = stateOf(score)
  const bars = score.tracks.flatMap((track) => track.staves[0]!.bars)
  const beats = bars.flatMap((bar) => bar.voices.flatMap((voice) => voice.beats))
  // A string no beat of the song plays, so the note fits in every beat.
  const added = () => fretted(6, 2)
  const commands = [
    ...score.masterBars.flatMap((_, index) => [insertBar(index), removeBar(index)]),
    ...beats.flatMap((beat) => [
      insertRest(beat.voice, beat.index, Quarter),
      // alphaTab gives a grace beat its length itself.
      ...(beat.graceType === model.GraceType.None ? [setDuration(beat, beat.duration === Half ? Eighth : Half)] : []),
      addNote(beat, added()),
      // Taking the only beat out of a bar that is a rest already changes nothing.
      ...(beat.voice.beats.length > 1 || !beat.isRest ? [removeBeat(beat)] : []),
    ]),
    ...beats.flatMap((beat) => beat.notes).map(removeNote),
  ]
  const wrong = commands.filter((command) => {
    if (!editor.do(command)) return true
    // The edit table reads each command's redo in full. Here the JSON is enough: it holds every note and link.
    const after = model.JsonConverter.scoreToJson(score)
    editor.undo()
    const undone = Bun.deepEquals(stateOf(score), before)
    editor.redo()
    const redone = model.JsonConverter.scoreToJson(score) === after && strayLinks(score).length === 0
    editor.undo()
    return !undone || !redone
  })
  expect(wrong.map((command) => command.label)).toEqual([])
})

test("removeNote of a beat's only let-ring note ends the beat's let ring", () => {
  const score = scoreOf("(3.3{lr} 5.4).4 5.3.4")
  const beat = beatOf(score, 0, 0)
  expect(beat.isLetRing).toBe(true)
  new ScoreEditor(score).do(removeNote(beat.notes[0]!))
  expect(beat.isLetRing).toBe(false)
})

test("removeBar of the only bar with a second voice leaves a staff of one voice", () => {
  const score = scoreOf("\\voice 3.3.1 | 5.3.1 \\voice r.1 | 3.6.1")
  const staff = score.tracks[0]!.staves[0]!
  const editor = new ScoreEditor(score)
  editor.do(removeBar(0))
  expect([...staff.filledVoices]).toEqual([0, 1])
  editor.do(insertBar(1))
  editor.do(removeBar(0))
  expect([...staff.filledVoices]).toEqual([0])
})

test("removeBeat of a bar that is already a rest changes nothing", () => {
  const score = scoreOf("r.1 | 3.3.1")
  expect(new ScoreEditor(score).do(removeBeat(beatOf(score, 0, 0)))).toBe(false)
})

test("an edit keeps a slide between two pitches, which only a MusicXML file links", () => {
  const xmlNote = (step: string, slide: string) => `
    <note><pitch><step>${step}</step><octave>4</octave></pitch><duration>2</duration><type>half</type>
      <notations><slide type="${slide}" number="1"/></notations></note>`
  const xml = `<?xml version="1.0"?><score-partwise version="4.0">
    <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
    <part id="P1"><measure number="1">
      <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      ${xmlNote("E", "start")}${xmlNote("G", "stop")}
    </measure></part></score-partwise>`
  const score = importer.ScoreLoader.loadScoreFromBytes(new TextEncoder().encode(xml), new Settings())
  const [from, to] = [noteOf(score, 0, 0), noteOf(score, 0, 1)]
  expect(from.slideTarget).toBe(to)
  new ScoreEditor(score).do(setGhost(to, true))
  expect(from.slideTarget).toBe(to)
  expect(from.slideOutType).toBe(model.SlideOutType.Shift)
})

describe("a command that does not fit the score is refused", () => {
  const refused = (song: string, command: (score: model.Score) => ScoreCommand) => () => {
    const score = scoreOf(song)
    new ScoreEditor(score).do(command(score))
  }

  test("a bar outside the score", () => {
    for (const index of [-1, 3, 0.5]) expect(refused("3.3.1 | 5.3.1", () => insertBar(index))).toThrow(RangeError)
    for (const index of [-1, 2, 0.5]) expect(refused("3.3.1 | 5.3.1", () => removeBar(index))).toThrow(RangeError)
  })

  test("the last bar left", () => {
    expect(refused("3.3.1", () => removeBar(0))).toThrow("last bar")
  })

  test("a rest outside the voice", () => {
    for (const index of [-1, 2]) {
      expect(refused("3.3.1", (score) => insertRest(voiceOf(score, 0), index, Quarter))).toThrow(RangeError)
    }
  })

  test("a note that is already in a beat", () => {
    expect(refused("3.3.4 5.3.4", (score) => addNote(beatOf(score, 0, 1), noteOf(score, 0, 0)))).toThrow("already")
  })

  test("a note that is in another editor's score, which stays as it was", () => {
    const [here, there] = [scoreOf("3.3.4"), scoreOf("4.4.4")]
    const [editor, other] = [new ScoreEditor(here), new ScoreEditor(there)]
    const theirs = noteOf(there, 0, 0)
    expect(() => editor.do(addNote(beatOf(here, 0, 0), theirs))).toThrow("already")
    expect(theirs.beat).toBe(beatOf(there, 0, 0))
    expect(beatOf(here, 0, 0).notes).toHaveLength(1)
    expect(editor.canUndo).toBe(false)
    expect(other.do(setFret(theirs, 9))).toBe(true)
  })

  test("a new fret for a tied note, which alphaTab would set back", () => {
    expect(refused("3.3.4 -.3.4", (score) => setFret(noteOf(score, 0, 1), 5))).toThrow("tied")
  })

  test("a target in another score", () => {
    const other = scoreOf("3.3.1")
    expect(refused("3.3.1", () => setGhost(noteOf(other, 0, 0), true))).toThrow("not in the score")
    expect(refused("3.3.1", () => insertRest(voiceOf(other, 0), 0, Quarter))).toThrow("not in the score")
  })
})
