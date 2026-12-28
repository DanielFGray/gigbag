import { describe, expect, test } from "bun:test"
import { model } from "@coderline/alphatab"
import { scoreOf, SONG, texOf } from "../../test/score.ts"
import { ScoreEditor } from "./editor.ts"
import {
  addNote,
  insertBar,
  insertRest,
  removeBar,
  removeBeat,
  removeNote,
  setAccent,
  setDynamics,
  setDuration,
  setFret,
  setGhost,
} from "./commands.ts"

/** The guitar track's tab staff: bar 0 has fret 0 and fret 0, bar 1 frets 1 and 3, bar 2 is 3/4. */
function guitarOf(score: model.Score) {
  return {
    staff: score.tracks[0]!.staves[0]!,
    bar: (index: number) => score.tracks[0]!.staves[0]!.bars[index]!,
    beat: (bar: number, beat: number) => score.tracks[0]!.staves[0]!.bars[bar]!.voices[0]!.beats[beat]!,
  }
}

describe("note commands", () => {
  test("addNote puts a built note on a string and undo takes it back", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const before = texOf(score)
    const { beat, bar } = guitarOf(score)
    const note = new model.Note()
    note.string = 2
    note.fret = 3
    editor.do(addNote(bar(0).voices[0]!.beats[0]!, note))
    expect(beat(0, 0)!.notes.map((n) => [n.string, n.fret])).toEqual([
      [1, 0],
      [2, 3],
    ])
    expect(beat(0, 0)!.getNoteOnString(2)).toBe(note)
    editor.undo()
    expect(beat(0, 0)!.notes.length).toBe(1)
    expect(beat(0, 0)!.getNoteOnString(2)).toBeNull()
    expect(texOf(score)).toBe(before)
    editor.redo()
    expect(beat(0, 0)!.notes.length).toBe(2)
  })

  test("removeNote renumbers the notes that stay, so indexes and lookups hold", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const before = texOf(score)
    const { beat } = guitarOf(score)
    const second = new model.Note()
    second.string = 2
    second.fret = 5
    editor.do(addNote(beat(0, 0)!, second))
    editor.do(removeNote(beat(0, 0)!.notes[0]!))
    expect(beat(0, 0)!.notes.map((n) => [n.index, n.fret])).toEqual([[0, 5]])
    expect(beat(0, 0)!.getNoteOnString(1)).toBeNull()
    expect(beat(0, 0)!.getNoteOnString(2)).toBe(second)
    editor.undoAll()
    expect(texOf(score)).toBe(before)
  })

  test("setFret moves a note and undo puts the old fret back", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const before = texOf(score)
    const note = guitarOf(score).beat(0, 0)!.notes[0]!
    editor.do(setFret(note, 5))
    expect(note.fret).toBe(5)
    editor.undo()
    expect(note.fret).toBe(0)
    expect(texOf(score)).toBe(before)
    editor.redo()
    expect(note.fret).toBe(5)
    expect(editor.head.command?.label).toBe("fret 5")
  })

  test("a note keeps a note from another beat out", () => {
    const score = scoreOf(SONG)
    const { bar } = guitarOf(score)
    expect(() => addNote(bar(1).voices[0]!.beats[0]!, bar(0).voices[0]!.beats[0]!.notes[0]!)).toThrow(
      "already belongs to another beat",
    )
  })

  test("removeNote refuses a note that belongs to no beat", () => {
    expect(() => removeNote(new model.Note())).toThrow("belongs to no beat")
  })

  test("a drum note round-trips through addNote and removeNote", () => {
    const score = scoreOf(`\\articulation K 36 \\instrument percussion :4 K K |`)
    const editor = new ScoreEditor(score)
    const before = texOf(score)
    const beat = score.tracks[0]!.staves[0]!.bars[0]!.voices[0]!.beats[0]!
    const kick = new model.Note()
    kick.percussionArticulation = 0
    editor.do(addNote(beat, kick))
    expect(beat.notes.length).toBe(2)
    editor.undo()
    expect(beat.notes.length).toBe(1)
    expect(texOf(score)).toBe(before)
  })
})

describe("note property commands", () => {
  test("setGhost marks a note and undo takes the mark off", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const before = texOf(score)
    const note = guitarOf(score).beat(0, 0)!.notes[0]!
    editor.do(setGhost(note, true))
    expect(note.isGhost).toBe(true)
    editor.undo()
    expect(note.isGhost).toBe(false)
    expect(texOf(score)).toBe(before)
    editor.redo()
    expect(note.isGhost).toBe(true)
    expect(editor.head.command?.label).toBe("ghost note")
  })

  test("setAccent sets an accentuation and undo restores it", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const before = texOf(score)
    const note = guitarOf(score).beat(0, 0)!.notes[0]!
    editor.do(setAccent(note, model.AccentuationType.Heavy))
    expect(note.accentuated).toBe(model.AccentuationType.Heavy)
    editor.undo()
    expect(note.accentuated).toBe(model.AccentuationType.None)
    expect(texOf(score)).toBe(before)
    editor.redo()
    expect(editor.head.command?.label).toBe("accent heavy")
  })

  test("setDynamics sets the beat's dynamics and the score passes them to its notes", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const before = texOf(score)
    const beat = guitarOf(score).beat(0, 0)!
    editor.do(setDynamics(beat, model.DynamicValue.FF))
    expect(beat.dynamics).toBe(model.DynamicValue.FF)
    expect(beat.notes[0]!.dynamics).toBe(model.DynamicValue.FF)
    editor.undo()
    expect(beat.dynamics).toBe(model.DynamicValue.F)
    expect(beat.notes[0]!.dynamics).toBe(model.DynamicValue.F)
    expect(texOf(score)).toBe(before)
    editor.redo()
    expect(editor.head.command?.label).toBe("dynamics ff")
  })

  test("setDuration changes a beat's note length and retimes what follows", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const before = texOf(score)
    const voice = guitarOf(score).bar(0).voices[0]!
    editor.do(setDuration(voice.beats[0]!, model.Duration.Eighth))
    expect(voice.beats[0]!.duration).toBe(model.Duration.Eighth)
    const eighthStart = voice.beats[1]!.playbackStart
    expect(eighthStart).toBe(voice.beats[0]!.playbackDuration)
    editor.undo()
    expect(voice.beats[0]!.duration).toBe(model.Duration.Quarter)
    expect(voice.beats[1]!.playbackStart).not.toBe(eighthStart)
    expect(texOf(score)).toBe(before)
    editor.redo()
    expect(voice.beats[1]!.playbackStart).toBe(eighthStart)
    expect(editor.head.command?.label).toBe("beat length eighth")
  })
})

describe("rest and beat commands", () => {
  test("insertRest puts a rest between beats and undo takes it out", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const before = texOf(score)
    const voice = guitarOf(score).bar(0).voices[0]!
    editor.do(insertRest(voice, 1, model.Duration.Quarter))
    expect(voice.beats.map((b) => b.isRest)).toEqual([false, true, false])
    expect(voice.beats[1]!.duration).toBe(model.Duration.Quarter)
    editor.undo()
    expect(voice.beats.length).toBe(2)
    expect(texOf(score)).toBe(before)
    editor.redo()
    expect(voice.beats.length).toBe(3)
    expect(texOf(score)).not.toBe(before)
  })

  test("removeBeat takes a beat out and undo puts it back where it was", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const before = texOf(score)
    const voice = guitarOf(score).bar(0).voices[0]!
    const first = voice.beats[0]!
    editor.do(removeBeat(first))
    expect(voice.beats.length).toBe(1)
    editor.undo()
    expect(voice.beats.length).toBe(2)
    expect(voice.beats[0]).toBe(first)
    expect(texOf(score)).toBe(before)
    editor.redo()
    expect(voice.beats.length).toBe(1)
  })

  test("insertRest refuses an index outside the voice's beats", () => {
    const score = scoreOf(SONG)
    const voice = guitarOf(score).bar(0).voices[0]!
    expect(() => insertRest(voice, 3, model.Duration.Quarter)).toThrow(RangeError)
  })
})

describe("bar commands", () => {
  test("insertBar gives every track an empty bar with the time signature of the bar before it", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const before = texOf(score)
    editor.do(insertBar(score, 2))
    expect(score.masterBars.length).toBe(4)
    expect(score.masterBars[2]!.timeSignatureNumerator).toBe(4)
    expect(score.masterBars[2]!.timeSignatureDenominator).toBe(4)
    for (const track of score.tracks) {
      const bar = track.staves[0]!.bars[2]!
      expect(bar.masterBar).toBe(score.masterBars[2])
      const rest = bar.voices[0]!.beats[0]!
      expect(rest.isFullBarRest).toBe(true)
      expect(bar.voices.length).toBe(track.staves[0]!.bars[0]!.voices.length)
    }
    editor.undo()
    expect(score.masterBars.length).toBe(3)
    expect(texOf(score)).toBe(before)
    editor.redo()
    expect(score.masterBars.length).toBe(4)
    expect(texOf(score)).not.toBe(before)
  })

  test("insertBar can append after the last bar and inherits its meter", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    editor.do(insertBar(score, 3))
    expect(score.masterBars.length).toBe(4)
    expect(score.masterBars[3]!.timeSignatureNumerator).toBe(3)
    expect(score.masterBars[3]!.timeSignatureDenominator).toBe(4)
  })

  test("removeBar takes the bar out of every track and undo restores it whole", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const before = texOf(score)
    const { bar } = guitarOf(score)
    const removed = bar(1)
    editor.do(removeBar(score, 1))
    expect(score.masterBars.length).toBe(2)
    expect(bar(1)).not.toBe(removed)
    editor.undo()
    expect(score.masterBars.length).toBe(3)
    expect(bar(1)).toBe(removed)
    expect(removed.voices[0]!.beats.length).toBe(2)
    expect(texOf(score)).toBe(before)
    editor.redo()
    expect(score.masterBars.length).toBe(2)
    expect(texOf(score)).not.toBe(before)
  })

  test("removing and restoring bars over and over keeps the score byte-equal", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const before = texOf(score)
    for (let round = 0; round < 3; round++) {
      editor.do(removeBar(score, 1))
      expect(texOf(score)).not.toBe(before)
      editor.undo()
      expect(texOf(score)).toBe(before)
    }
    editor.do(insertBar(score, 1))
    editor.undo()
    expect(texOf(score)).toBe(before)
  })

  test("the last bar of the score cannot be removed", () => {
    expect(() => removeBar(scoreOf('\\track "Guitar" 0.6.4 |'), 0)).toThrow("last bar")
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    editor.do(removeBar(score, 1))
    editor.do(removeBar(score, 0))
    expect(score.masterBars.length).toBe(1)
    expect(() => removeBar(score, 0)).toThrow("last bar")
  })

  test("bar indexes outside the score are refused before anything changes", () => {
    const score = scoreOf(SONG)
    expect(() => insertBar(score, 4)).toThrow(RangeError)
    expect(() => removeBar(score, 3)).toThrow(RangeError)
    expect(() => insertBar(score, -1)).toThrow(RangeError)
    expect(score.masterBars.length).toBe(3)
  })
})
