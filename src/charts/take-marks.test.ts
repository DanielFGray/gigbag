import { describe, expect, test } from "bun:test"
import { model } from "@coderline/alphatab"
import { scoreOf } from "../../test/score.ts"
import { gradeTake } from "./score-take.ts"
import { MARK_COLOURS, markTake, MISSED_TEXT } from "./take-marks.ts"

const envelope = { rateHz: 100 as const, levels: "" }
const graded = (tex: string, notesMs: ReadonlyArray<number>) => {
  const score = scoreOf(`\\tempo 120 . ${tex}`)
  return { score, report: gradeTake(score, { track: 0, speed: 1 }, { notesMs, latencyMs: 0, envelope }) }
}

/** Each beat of the score as its ✕ text and, for each note, the colour it is drawn in. */
const looks = (score: model.Score) =>
  score.tracks[0]!.staves[0]!.bars.flatMap((bar) =>
    bar.voices[0]!.beats.map((beat) => ({
      text: beat.text,
      notes: beat.notes.map((note) => ({
        colour: note.style?.colors.get(model.NoteSubElement.GuitarTabFretNumber)?.rgba?.toLowerCase() ?? null,
        head: note.style?.noteHead ?? null,
      })),
    })),
  )

const plain = { colour: null, head: null }
const tight = { colour: MARK_COLOURS.tight, head: null }
const missed = { colour: MARK_COLOURS.missed, head: model.MusicFontSymbol.NoteheadXBlack }

describe("markTake", () => {
  test("colours each played note, crosses each missed one, and puts the score back", () => {
    const { score, report } = graded("0.6.4{txt Am} 0.6.4 0.6.4 0.6.4", [0, 500, 1500])
    const before = looks(score)

    const restore = markTake(score, report)
    expect(looks(score)).toEqual([
      { text: "Am", notes: [tight] },
      { text: null, notes: [tight] },
      { text: MISSED_TEXT, notes: [missed] },
      { text: null, notes: [tight] },
    ])
    restore()
    expect(looks(score)).toEqual(before)
  })

  test("leaves a tied note unmarked, and a legato note that was not heard", () => {
    const { score, report } = graded("3.6{h}.4 5.6.4 0.6.4 -.6.4", [0, 1000])
    markTake(score, report)
    expect(looks(score).map((beat) => beat.notes[0])).toEqual([tight, plain, tight, plain])
  })

  test("a bar a repeat plays twice shows its worse pass", () => {
    // Played the first time through, skipped the second.
    const { score, report } = graded("\\ro \\rc 2 0.6.2 0.5.2", [0, 1000, 2000])
    markTake(score, report)
    expect(looks(score)).toEqual([
      { text: null, notes: [tight] },
      { text: MISSED_TEXT, notes: [missed] },
    ])
  })
})
