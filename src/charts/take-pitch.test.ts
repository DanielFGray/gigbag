import { expect, test } from "bun:test"
import type { PitchNote } from "./pitch-notes.ts"
import { notesOnTakeClock, pcmWav } from "./take-pitch.ts"

test("pcmWav reads a 16-bit mono WAV's samples and rate", () => {
  const pcm = new Int16Array([0, 16384, -32768])
  const bytes = new ArrayBuffer(44 + pcm.byteLength)
  const view = new DataView(bytes)
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i))
  }
  text(0, "RIFF")
  text(8, "WAVE")
  text(12, "fmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 48_000, true)
  view.setUint32(28, 96_000, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, "data")
  view.setUint32(40, pcm.byteLength, true)
  pcm.forEach((sample, i) => view.setInt16(44 + i * 2, sample, true))

  const read = pcmWav(bytes)
  expect(read.sampleRate).toBe(48_000)
  expect(Array.from(read.samples)).toEqual([0, 0.5, -1])
})

test("notesOnTakeClock moves audio times onto the click clock after latency", () => {
  const note: PitchNote = { atMs: 100, durationMs: 300, pitch: 60, amplitude: 0.8, contourCents: [0] }
  const [moved] = notesOnTakeClock(
    [note],
    { audioStartFrame: 1000, click: { startFrame: 5000 }, latency: { measuredMs: 20 } },
    1000,
  )
  expect(moved!).toEqual({ ...note, atMs: 100 + (1000 - 5000) - 20 })
})
