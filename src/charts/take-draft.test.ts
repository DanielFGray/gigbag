import { describe, expect, test } from "bun:test"
import { importer, Settings } from "@coderline/alphatab"
import type { PitchNote } from "./pitch-notes.ts"
import { type DraftedTake, draftTake, NO_ADJUSTMENTS } from "./take-draft.ts"

/** At 120 BPM a beat is 500 ms; the mic hears everything 100 ms late, and its audio starts 2 s before beat 1. */
const take = (notesMs: ReadonlyArray<number>): DraftedTake => ({
  notesMs: notesMs.map((ms) => ms + 100),
  latency: { measuredMs: 100, reportedMs: null },
  audioStartFrame: 0,
  sampleRate: 1000,
  click: { startFrame: 2000 },
})

const heardAt = (atMs: number, durationMs: number, ...pitches: Array<number>): Array<PitchNote> =>
  pitches.map((pitch) => ({ atMs, durationMs, pitch, amplitude: 0.8, contourCents: [0] }))

const staff = importer.ScoreLoader.loadAlphaTex(
  "\\staff {tabs}\n\\tuning E4 B3 G3 D3 A2 E2\n\\ts 4 4 r.1 | r.1 | r.1",
  new Settings(),
).tracks[0]!.staves[0]!

describe("draftTake", () => {
  // Bar 1 of the score is not selected; the take was played over bars 2 and 3.
  const played = take([0, 1500])
  const heard = [...heardAt(0, 500, 40), ...heardAt(1500, 1000, 45, 52, 57)]
  const bars = { first: 1, last: 2 }

  test("writes the selected bars, and places each note in the draft and in the audio", () => {
    const draft = draftTake(played, heard, staff, bars)!

    expect(draft.score.masterBars.length).toBe(2)
    expect(draft.notes.map((note) => note.audioSeconds)).toEqual([2.1, 3.6])
    // The second note starts on beat 4 and sounds into the next bar, so both write it.
    expect(draft.notes.map((note) => [...new Set(note.beats.map((beat) => beat.bar))])).toEqual([[0], [0, 1]])
    expect(draft.notes.map((note) => note.shape.map((p) => [p.string, p.fret]))).toEqual([
      [[0, 0]],
      [
        [1, 0],
        [2, 2],
        [3, 2],
      ],
    ])
    expect(draft.notes[1]!.chord).toBe("A5")
  })

  test("matches pitches after a long measured latency", () => {
    const played = { ...take([0, 500]), notesMs: [350, 850], latency: { measuredMs: 350, reportedMs: null } }
    const draft = draftTake(played, [...heardAt(0, 100, 40), ...heardAt(500, 100, 45)], staff, bars)!
    expect(draft.notes.map((note) => note.shape)).toEqual([[{ string: 0, fret: 0 }], [{ string: 1, fret: 0 }]])
  })

  test("refuses a draft across a tempo change", () => {
    const changing = importer.ScoreLoader.loadAlphaTex(
      String.raw`\tempo 100 \staff {tabs} \tuning E4 B3 G3 D3 A2 E2
      . r.1 | \tempo 140 r.1`,
      new Settings(),
    ).tracks[0]!.staves[0]!
    expect(draftTake(take([0, 600, 1200, 1800, 2400]), heard, changing, { first: 0, last: 1 })).toBeNull()
  })

  test("a fix stays on its note through a shift of the take", () => {
    const chord = draftTake(played, heard, staff, bars)!.notes[1]!
    const fixes = new Map([[chord.onsetMs, { shape: [{ string: 0, fret: 5 }], chord: 'Am"7' }]])

    const draft = draftTake(played, heard, staff, bars, { ...NO_ADJUSTMENTS, shift: 1, fixes })!

    const fixed = draft.notes[1]!
    expect([fixed.shape, fixed.chord]).toEqual([[{ string: 0, fret: 5 }], "Am7"])
    const beat = draft.score.tracks[0]!.staves[0]!.bars[0]!.voices[0]!.beats[fixed.beats[0]!.beat]!
    expect([beat.playbackStart, beat.notes[0]!.fret]).toEqual([3 * 960 + 240, 5])
  })

  test("leaves out, and counts, a note that lands past the selected bars", () => {
    const draft = draftTake(take([0, 2000]), heardAt(0, 300, 40), staff, { first: 1, last: 1 })!

    expect(draft.notes.length).toBe(1)
    expect(draft.reading.outside).toBe(1)
  })
})
