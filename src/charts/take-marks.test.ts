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
    bar.voices
      .flatMap((voice) => (voice.isEmpty ? [] : voice.beats))
      .map((beat) => ({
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

  test("marks a harmonic, which sounds at another pitch than the fret it is played on", () => {
    const { score, report } = graded("7.6{nh}.4 5.6{nh}.4 12.6{nh}.4 0.6.4", [])
    markTake(score, report)
    expect(looks(score).map((beat) => beat.notes[0])).toEqual([missed, missed, missed, missed])
  })

  test("leaves a legato note that was not heard", () => {
    const { score, report } = graded("3.6{h}.4 5.6.4 0.6.2", [0, 1000])
    markTake(score, report)
    expect(looks(score).map((beat) => beat.notes[0])).toEqual([tight, plain, tight])
  })

  test("leaves a tied note alone when a new note of its pitch is struck with it", () => {
    // The A at the 5th fret rings on into beat 2, where the open A string plays the same pitch; beat 2 is missed.
    const { score, report } = graded("(5.6 0.5).4 (-.6 0.5).4", [0])
    markTake(score, report)
    expect(looks(score).map((beat) => beat.notes)).toEqual([
      [tight, tight],
      [plain, missed],
    ])
  })

  test("a note ringing in one voice keeps its own mark when another voice's note is missed", () => {
    // Voice 1 holds a low E over the bar; voice 2's two notes under it are not played.
    const { score, report } = graded("\\voice 0.6.1 \\voice r.4 5.3.4 5.3.2", [0])
    markTake(score, report)
    expect(looks(score).flatMap((beat) => beat.notes)).toEqual([tight, missed, missed])
  })

  test("a bar a repeat plays twice shows its worse pass", () => {
    // The second note is skipped the first time through and played the second.
    const { score, report } = graded("\\ro \\rc 2 0.6.2 0.5.2", [0, 2000, 3000])
    expect(report.onsets.map((onset) => onset.status)).toEqual(["played", "missed", "played", "played"])
    markTake(score, report)
    expect(looks(score)).toEqual([
      { text: null, notes: [tight] },
      { text: MISSED_TEXT, notes: [missed] },
    ])
  })
})
