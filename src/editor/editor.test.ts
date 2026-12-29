import { describe, expect, test } from "bun:test"
import { exporter, importer, model } from "@coderline/alphatab"
import { scoreOf, SONG, stateOf } from "../../test/score.ts"
import type { ScoreCommand } from "./change.ts"
import { addNote, insertBar, removeBeat, removeNote, setFret } from "./commands.ts"
import { ScoreEditor } from "./editor.ts"

/** A command that sets the score's title, the cheapest change to drive the tree with. */
function setTitle(title: string): ScoreCommand {
  return { label: `title ${title}`, apply: (score) => void (score.title = title) }
}

function firstBeatOf(score: model.Score, bar: number): model.Beat {
  return score.tracks[0]!.staves[0]!.bars[bar]!.voices[0]!.beats[0]!
}

function fretted(string: number, fret: number): model.Note {
  const note = new model.Note()
  note.string = string
  note.fret = fret
  return note
}

describe("ScoreEditor", () => {
  test("a note added after another score was loaded is saved to Guitar Pro beside the notes already there", () => {
    const editor = new ScoreEditor(scoreOf(String.raw`3.3.4 5.3.4 r.2`))
    // alphaTab counts its ids from 0 again for each score it loads.
    scoreOf(String.raw`1.1.4`)
    editor.do(addNote(editor.score.tracks[0]!.staves[0]!.bars[0]!.voices[0]!.beats[2]!, fretted(4, 7)))
    const saved = importer.ScoreLoader.loadScoreFromBytes(new exporter.Gp7Exporter().export(editor.score))
    const beats = saved.tracks[0]!.staves[0]!.bars[0]!.voices[0]!.beats
    expect(beats.map((beat) => beat.notes.map((note) => note.fret))).toEqual([[3], [5], [7]])
  })

  test("applies a command and records it as the newest edit", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    expect(editor.canUndo).toBe(false)
    expect(editor.canRedo).toBe(false)
    editor.do(setTitle("New"))
    expect(editor.score.title).toBe("New")
    expect(editor.head.command?.label).toBe("title New")
    expect(editor.canUndo).toBe(true)
    expect(editor.canRedo).toBe(false)
  })

  test("undo takes the newest edit back and redo brings it again", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    const original = editor.score.title
    editor.do(setTitle("New"))
    expect(editor.undo()).toBe(true)
    expect(editor.score.title).toBe(original)
    expect(editor.head.command).toBeNull()
    expect(editor.canUndo).toBe(false)
    expect(editor.redo()).toBe(true)
    expect(editor.score.title).toBe("New")
    expect(editor.undo()).toBe(true)
    expect(editor.undo()).toBe(false)
  })

  test("undoAll and redoAll walk the whole branch and count the steps", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    const original = editor.score.title
    editor.do(setTitle("One"))
    editor.do(setTitle("Two"))
    editor.do(setTitle("Three"))
    expect(editor.undoAll()).toBe(3)
    expect(editor.score.title).toBe(original)
    expect(editor.redoAll()).toBe(3)
    expect(editor.score.title).toBe("Three")
  })

  test("editing after an undo branches, and the abandoned branch stays reachable", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    editor.do(setTitle("One"))
    editor.do(setTitle("Two"))
    editor.undo()
    editor.do(setTitle("Three"))
    const fork = editor.head.parent!
    expect(editor.score.title).toBe("Three")
    expect(fork.children.length).toBe(2)

    editor.jumpTo(fork.children[0]!)
    expect(editor.score.title).toBe("Two")
    editor.jumpTo(fork.children[1]!)
    expect(editor.score.title).toBe("Three")
  })

  test("redo follows the branch that was edited last, until a jump picks another", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    editor.do(setTitle("One"))
    editor.do(setTitle("Two"))
    editor.undo()
    editor.do(setTitle("Three"))
    editor.undoAll()
    expect(editor.redoAll()).toBe(2)
    expect(editor.score.title).toBe("Three")

    editor.undoAll()
    editor.jumpTo(editor.branches()[0]!)
    editor.jumpTo(editor.head.children[0]!)
    editor.undoAll()
    expect(editor.redoAll()).toBe(2)
    expect(editor.score.title).toBe("Two")
  })

  test("jumpTo reaches a middle node from anywhere on the tree", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    editor.do(setTitle("One"))
    const first = editor.head
    editor.do(setTitle("Two"))
    const second = editor.head
    editor.undoAll()
    editor.jumpTo(first)
    expect(editor.score.title).toBe("One")
    editor.jumpTo(second)
    expect(editor.score.title).toBe("Two")
    editor.undoAll()
    editor.jumpTo(first)
    expect(editor.score.title).toBe("One")
  })

  test("jumpTo refuses a node that belongs to another editor's history", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    const other = new ScoreEditor(scoreOf(SONG))
    other.do(setTitle("Other"))
    expect(() => editor.jumpTo(other.head)).toThrow("another editor")
  })

  test("a node keeps its identity and its place in the tree across edits", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    editor.do(setTitle("One"))
    const node = editor.head
    editor.do(setTitle("Two"))
    editor.undoAll()
    editor.jumpTo(node)
    expect(editor.head).toBe(node)
    expect(node.id).toBe(1)
    expect(node.parent!.id).toBe(0)
  })

  test("redo gives back the objects an edit made, so an edit inside an inserted bar comes back with it", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    editor.do(insertBar(1))
    editor.do(addNote(firstBeatOf(score, 1), fretted(2, 7)))
    const tip = editor.head
    const edited = stateOf(score)
    editor.undoAll()
    editor.redoAll()
    expect(stateOf(score)).toEqual(edited)
    editor.undoAll()
    editor.jumpTo(tip)
    expect(stateOf(score)).toEqual(edited)
  })

  test("a note used on two branches is where each branch put it", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const note = firstBeatOf(score, 0).notes[0]!
    editor.do(removeNote(note))
    const removed = editor.head
    editor.do(addNote(firstBeatOf(score, 1), note))
    editor.do(setFret(note, 9))
    const moved = stateOf(score)
    const movedNode = editor.head
    editor.jumpTo(removed)
    editor.do(addNote(firstBeatOf(score, 2), note))
    editor.undoAll()
    expect(note.beat).toBe(firstBeatOf(score, 0))
    expect(note.fret).toBe(0)
    editor.jumpTo(movedNode)
    expect(stateOf(score)).toEqual(moved)
  })

  test("one command can be done twice, and each undo gives back what was there before that time", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const note = firstBeatOf(score, 0).notes[0]!
    const toFive = setFret(note, 5)
    editor.do(toFive)
    editor.do(setFret(note, 7))
    editor.do(toFive)
    editor.undo()
    expect(note.fret).toBe(7)
    editor.undoAll()
    expect(note.fret).toBe(0)
  })

  test("a command that throws halfway leaves the score and the history as they were", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    editor.do(setTitle("One"))
    const before = stateOf(score)
    const head = editor.head
    const halfway: ScoreCommand = {
      label: "halfway",
      apply(target) {
        target.title = "Half"
        target.masterBars.pop()
        throw new Error("no further")
      },
    }
    expect(() => editor.do(halfway)).toThrow("no further")
    expect(stateOf(score)).toEqual(before)
    expect(editor.head).toBe(head)
    expect(head.children).toEqual([])
    // The next edit starts from the score as it was put back, with nothing of the failed one in it.
    expect(editor.do(setTitle("One"))).toBe(false)
  })

  test("a command that leaves a score alphaTab cannot finish is taken back", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const before = stateOf(score)
    // alphaTab reads on into the next bar's voice, which must have a beat.
    const emptyVoice: ScoreCommand = {
      label: "empty voice",
      apply: (target) => void (firstBeatOf(target, 1).voice.beats = []),
    }
    expect(() => editor.do(emptyVoice)).toThrow()
    expect(stateOf(score)).toEqual(before)
    expect(editor.canUndo).toBe(false)
  })

  test("a command that changes nothing adds no edit, and keeps what redo would follow", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    editor.do(setTitle("One"))
    editor.undo()
    expect(editor.do(setFret(firstBeatOf(score, 0).notes[0]!, 0))).toBe(false)
    expect(editor.canUndo).toBe(false)
    expect(editor.redo()).toBe(true)
    expect(score.title).toBe("One")
  })

  test("taking a number off a field, which alphaTab marks with NaN, is an edit", () => {
    const score = scoreOf("r.4 3.3.4")
    const editor = new ScoreEditor(score)
    const rest = firstBeatOf(score, 0)
    const restLine = (tone: number): ScoreCommand => ({
      label: "rest line",
      apply: () => void (rest.restDisplayTone = tone),
    })
    editor.do(restLine(5))
    expect(editor.do(restLine(Number.NaN))).toBe(true)
    expect(rest.restDisplayTone).toBeNaN()
    editor.undo()
    expect(rest.restDisplayTone).toBe(5)
  })

  test("a field a command adds to a note is recorded like the note's own", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const note: model.Note & { comment?: string } = firstBeatOf(score, 0).notes[0]!
    editor.do({ label: "comment", apply: () => void (note.comment = "check this") })
    editor.undo()
    expect(note.comment).toBeUndefined()
    editor.redo()
    expect(note.comment).toBe("check this")
  })

  test("an edit after an undo or a redo records nothing of the edit that was undone or redone", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    editor.do(insertBar(1))
    editor.undo()
    expect(editor.do(setTitle(score.title))).toBe(false)
    editor.redo()
    expect(editor.do(setTitle(score.title))).toBe(false)
  })

  test("undo leaves alone what was set on the score outside the edit", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    editor.do(setTitle("One"))
    score.artist = "Set by the app"
    editor.undo()
    expect(score.artist).toBe("Set by the app")
  })

  test("an edit that an earlier one took the target from is refused", () => {
    const score = scoreOf(SONG)
    const editor = new ScoreEditor(score)
    const beat = firstBeatOf(score, 0)
    const note = beat.notes[0]!
    editor.do(removeBeat(beat))
    expect(() => editor.do(setFret(note, 3))).toThrow("the note is not in the score")
    expect(() => editor.do(addNote(beat, fretted(2, 1)))).toThrow("the beat is not in the score")
  })
})
