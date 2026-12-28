import { describe, expect, test } from "bun:test"
import { BasicPitch } from "@spotify/basic-pitch"
import * as tf from "@tensorflow/tfjs"
import { setWasmPaths } from "@tensorflow/tfjs-backend-wasm"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { readWav, SAMPLE_RATE } from "../../scripts/soundfont.ts"
import { SUNG_TAKES } from "../../scripts/sungTake.ts"
import { readPhrase } from "./phrase.ts"
import type { PitchNote } from "./pitch-notes.ts"
import { pitchNotesOf, resampleForPitch } from "./pitch-notes.ts"
import { alignTake } from "./score-align.ts"
import { scoreOnsets } from "./score-onsets.ts"
import { attachPitches, gradePitch } from "./score-pitch.ts"
import { notesOnTakeClock } from "./take-pitch.ts"

const require = createRequire(import.meta.url)
const packageDir = (name: string) => join(require.resolve(`${name}/package.json`), "..")
setWasmPaths(join(packageDir("@tensorflow/tfjs-backend-wasm"), "dist") + "/")
if (!(await tf.setBackend("wasm"))) throw new Error("basic-pitch model test needs the wasm backend")
await tf.ready()
// The DOM preload replaces fetch, which refuses file: URLs; read the model files directly.
const localFetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
  const bytes = readFileSync(fileURLToPath(url))
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => JSON.parse(bytes.toString("utf8")),
    text: async () => bytes.toString("utf8"),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  }
}) as unknown as typeof fetch
const model = await tf.loadGraphModel(`file://${join(packageDir("@spotify/basic-pitch"), "model", "model.json")}`, {
  fetchFunc: localFetch,
})
const transcribeModel = new BasicPitch(Promise.resolve(model))

async function transcribe(samples: Float32Array, sampleRate: number): Promise<ReadonlyArray<PitchNote>> {
  const frames: Array<number[]> = []
  const onsets: Array<number[]> = []
  const contours: Array<number[]> = []
  await transcribeModel.evaluateModel(
    resampleForPitch(samples, sampleRate),
    (f, o, c) => {
      for (const row of f) frames.push(row)
      for (const row of o) onsets.push(row)
      for (const row of c) contours.push(row)
    },
    () => {},
  )
  return pitchNotesOf(frames, onsets, contours)
}

function writtenOnsets(tex: string) {
  const read = readPhrase(tex, null)
  if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
  const score = read.score
  return scoreOnsets(score, { track: 0, bars: { first: 0, last: score.masterBars.length - 1 }, speed: 1 })
}

const fixture = (name: string) => {
  const tex = readFileSync(join(import.meta.dir, "../../test/fixtures/pitch", `${name}.atex`), "utf8")
  const audio = readWav(readFileSync(join(import.meta.dir, "../../test/fixtures/pitch", `${name}.wav`)))
  return { onsets: writtenOnsets(tex), audio }
}

describe("basic-pitch on rendered takes", () => {
  test("a guitar chord, bend, vibrato and slide are graded from its clip", async () => {
    const { onsets, audio } = fixture("guitar")
    const notes = await transcribe(audio, SAMPLE_RATE)
    const played = onsets.map((onset) => onset.atMs)
    const alignment = alignTake(attachPitches(played, notes), onsets)
    const grades = gradePitch(alignment, notes)
    expect(grades).toHaveLength(5)
    // Chord on a low E: the expected pitches drop the +28 overtone basic-pitch hears.
    expect(grades[0]).toMatchObject({ verdict: "right", sounded: [40, 47, 52], missing: [], extra: [] })
    for (const grade of grades) {
      expect(grade).not.toBeNull()
      expect(grade!.verdict).toBe("right")
      expect(grade!.cents).not.toBeNull()
      expect(Math.abs(grade!.cents!)).toBeLessThan(20)
    }
    // Bend up two semitones reaches C4; the slide's destination reaches its C4.
    expect(grades[1]!.targetReached).toBe(true)
    expect(grades[3]!.targetReached).toBeNull()
    expect(grades[4]!.targetReached).toBe(true)
    // The written vibrato is wider than the unvibrated notes around it.
    expect(grades[2]!.vibratoCents!).toBeGreaterThan(30)
    expect(grades[0]!.vibratoCents!).toBeLessThan(15)
  }, 120_000)

  test("piano chords and a held note are graded from its clip", async () => {
    const { onsets, audio } = fixture("piano")
    const notes = await transcribe(audio, SAMPLE_RATE)
    const played = onsets.map((onset) => onset.atMs)
    const alignment = alignTake(attachPitches(played, notes), onsets)
    const grades = gradePitch(alignment, notes)
    expect(grades).toHaveLength(3)
    expect(grades[0]).toMatchObject({ verdict: "right", sounded: [60, 64, 67], missing: [], extra: [] })
    expect(grades[1]).toMatchObject({ verdict: "right", sounded: [62, 65, 69], missing: [], extra: [] })
    expect(grades[2]).toMatchObject({ verdict: "right", sounded: [72], missing: [], extra: [] })
    for (const grade of grades) {
      expect(Math.abs(grade!.cents!)).toBeLessThan(20)
      expect(grade!.vibratoCents!).toBeLessThan(25)
    }
  }, 120_000)

  test("a synthetic sung take is graded with its vibrato width and cents", async () => {
    const sampleRate = 48_000
    const beat = 60 / 90
    const take = SUNG_TAKES[0]!
    const seconds = 1 + 4 * beat + 0.5
    const audio = take.render(sampleRate).slice(0, Math.round(seconds * sampleRate))
    const notes = notesOnTakeClock(
      await transcribe(audio, sampleRate),
      { audioStartFrame: 0, click: { startFrame: sampleRate }, latency: { measuredMs: 0 } },
      sampleRate,
    )
    const onsets = writtenOnsets("\\tempo 90 . \\instrument 0 \\staff {score} A3.4 B3.4 C4.4 D4.4")
    const played = onsets.map((onset) => onset.atMs)
    const alignment = alignTake(attachPitches(played, notes), onsets)
    const grades = gradePitch(alignment, notes)
    expect(grades.map((grade) => grade?.sounded)).toEqual([[57], [59], [60], [62]])
    for (const grade of grades) {
      expect(grade).toMatchObject({ verdict: "right", missing: [], extra: [] })
      expect(Math.abs(grade!.cents!)).toBeLessThan(15)
      expect(grade!.vibratoCents!).toBeGreaterThan(25)
    }
  }, 120_000)
})
