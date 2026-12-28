import { describe, expect, test } from "bun:test"
import { onsetPitches } from "./onset-pitches.ts"
import type { PitchNote } from "./pitch-notes.ts"

const note = (atMs: number, pitch: number, amplitude: number): PitchNote => ({
  atMs,
  durationMs: 200,
  pitch,
  amplitude,
  contourCents: [],
})

describe("onsetPitches", () => {
  test("classes each onset by how many notes were played, and gives null where none was heard", () => {
    // A low E under its own overtones; then a power chord with the octave played; then silence.
    const notes = [
      note(0, 40, 0.6),
      note(0, 52, 0.4),
      note(0, 59, 0.55),
      note(500, 40, 0.6),
      note(500, 47, 0.6),
      note(1000, 40, 0.6),
      note(1000, 47, 0.6),
      note(1000, 52, 0.55),
    ]
    expect(onsetPitches([0, 500, 1000, 2000], notes, { singleLine: false })).toEqual([
      { pitches: [40], shape: "single", soundsMs: 200 },
      { pitches: [40, 47], shape: "two-note", soundsMs: 200 },
      { pitches: [40, 47, 52], shape: "chord", soundsMs: 200 },
      null,
    ])
  })

  test("drops a stray quiet note that is no overtone of the one played", () => {
    // The model's notes around the A3 of the five-over-four SoundFont render: a short D4 at half its
    // loudness. The onset is 4 ms earlier than in the render, where the D4 starts just outside the A3's window.
    const notes = [note(1080, 62, 0.36), note(1173, 57, 0.72)]
    expect(onsetPitches([1200], notes, { singleLine: false })).toEqual([
      { pitches: [57], shape: "single", soundsMs: 173 },
    ])
  })

  test("a single-line instrument keeps the loudest note, which need not be the lowest", () => {
    const notes = [note(0, 28, 0.35), note(0, 40, 0.7), note(0, 47, 0.6)]
    expect(onsetPitches([0], notes, { singleLine: true })).toEqual([{ pitches: [40], shape: "single", soundsMs: 200 }])
  })

  test("sounds until the last of its played notes stops, not its dropped overtones", () => {
    const notes = [
      { ...note(30, 40, 0.6), durationMs: 300 },
      { ...note(0, 47, 0.6), durationMs: 450 },
      { ...note(0, 52, 0.3), durationMs: 900 },
    ]
    expect(onsetPitches([0], notes, { singleLine: false })).toMatchObject([{ pitches: [40, 47], soundsMs: 450 }])
  })
})
