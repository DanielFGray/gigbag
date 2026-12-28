import { describe, expect, test } from "bun:test"
import { BasicPitch } from "@spotify/basic-pitch"
import type { model as alphaTabModel } from "@coderline/alphatab"
import * as tf from "@tensorflow/tfjs"
import { setWasmPaths } from "@tensorflow/tfjs-backend-wasm"
import { readdirSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { LEAD_SECONDS, listen } from "../../scripts/onsets.ts"
import { readWav, SAMPLE_RATE } from "../../scripts/soundfont.ts"
import { SUNG_TAKES } from "../../scripts/sungTake.ts"
import { chordPractice, followChords, timeChords } from "./chord-practice.ts"
import { renderLyrics } from "./lyrics.ts"
import { onsetPitches } from "./onset-pitches.ts"
import { readPhrase } from "./phrase.ts"
import type { PitchNote } from "./pitch-notes.ts"
import { transcribePitch } from "./pitch-notes.ts"
import { alignTake } from "./score-align.ts"
import { barTimeSignature } from "./score-bars.ts"
import { scoreOnsets } from "./score-onsets.ts"
import { attachPitches, gradePitch } from "./score-pitch.ts"
import { notesOnTakeClock } from "./take-pitch.ts"
import { takeTab } from "./take-tab.ts"
import { readTake } from "./take.ts"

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

const transcribe = (samples: Float32Array, sampleRate: number): Promise<ReadonlyArray<PitchNote>> =>
  transcribePitch(transcribeModel, samples, sampleRate)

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

  test("strummed chart chords are heard at pace and on the click, and a chord not played is not", async () => {
    const audio = readWav(readFileSync(join(import.meta.dir, "../../test/fixtures/pitch/chords.wav")))
    const notes = await transcribe(audio, SAMPLE_RATE)
    // The clip strums C, G, Am and F, each twice, a bar apiece at 90 bpm: a bar lasts 2667 ms.
    const played = chordPractice(renderLyrics("[|] [C] [|] [G] [|] [Am] [|] [F] [|]"), 4)
    const timed = timeChords(played.changes, played.beats!, notes, 90)
    for (const chord of timed) expect(Math.abs(chord!.offsetMs)).toBeLessThan(60)
    expect(followChords(played.changes, notes)).toEqual(timed.map((chord) => chord!.atMs))
    // Where the clip has Am, this chart asks for C, whose notes Am all but holds.
    const other = chordPractice(renderLyrics("[|] [C] [|] [G] [|] [C] [|] [F] [|]"), 4)
    expect(followChords(other.changes, notes).map((atMs) => atMs !== null)).toEqual([true, true, false, true])
  }, 120_000)
})

/**
 * Where the pitches read from a soundfont clip differ from its alphaTex, by
 * onset (0 first): the third note of the 7/8 riff also hears the second one's
 * release as a new note.
 */
const KNOWN_DIFFERENCES: Record<string, Record<number, ReadonlyArray<number>>> = { "seven-eight": { 2: [42, 47] } }

const barsWithRests = (score: alphaTabModel.Score) =>
  score.tracks[0]!.staves[0]!.bars.map((bar) => bar.voices[0]!.beats.some((beat) => beat.isRest))

describe("the pitches of a take's rhythm, on the soundfont fixtures", () => {
  const dir = join(import.meta.dir, "../../test/fixtures/soundfont")
  for (const file of readdirSync(dir).filter((file) => file.endsWith(".atex"))) {
    const name = file.slice(0, -".atex".length)
    test(`${name} gets the pitches of its alphaTex`, async () => {
      const read = readPhrase(readFileSync(join(dir, file), "utf8"), null)
      if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
      const { score } = read
      const written = scoreOnsets(score, { track: 0, bars: { first: 0, last: score.masterBars.length - 1 }, speed: 1 })
      const audio = readWav(readFileSync(join(dir, `${name}.wav`)))
      const heard = listen(audio, SAMPLE_RATE, 0).flatMap((placement) =>
        placement.frame === undefined ? [] : [(placement.frame / SAMPLE_RATE - LEAD_SECONDS) * 1000],
      )
      const [first, ...rest] = score.masterBars.map(barTimeSignature)
      const rhythm = readTake(heard, { bpm: score.tempo, meters: [first!, ...rest], expectedDelayMs: 0, shift: 0 })
      const notes = await transcribe(audio, SAMPLE_RATE)
      // The tab of the take sounds what was heard, and rests in the bars that write a rest and in no other.
      const sets = onsetPitches(rhythm.onsetsMs, notes, { singleLine: false })
      const tab = takeTab(rhythm, sets)
      const tabbed = readPhrase(tab.tex!, null)
      if (!("score" in tabbed)) throw new Error(tabbed.problems.map((p) => p.message).join("; "))
      expect(tab.leftOut).toEqual([])
      expect(
        scoreOnsets(tabbed.score, {
          track: 0,
          bars: { first: 0, last: tabbed.score.masterBars.length - 1 },
          speed: 1,
        }).map((onset) => onset.pitches),
      ).toEqual(sets.map((set) => set?.pitches ?? []))
      expect(barsWithRests(tabbed.score)).toEqual(barsWithRests(score))
      const pitches = (singleLine: boolean) =>
        onsetPitches(rhythm.onsetsMs, notes, { singleLine }).map((set) => set?.pitches ?? [])
      expect(pitches(false)).toEqual(written.map((onset, i) => KNOWN_DIFFERENCES[name]?.[i] ?? onset.pitches))
      // A riff read as a single-line instrument has none of the differences.
      if (written.every((onset) => onset.pitches.length === 1))
        expect(pitches(true)).toEqual(written.map((onset) => onset.pitches))
    }, 120_000)
  }
})

describe("the tab of a take", () => {
  test("rests where the clip's notes are let go, and holds its long and tied notes", async () => {
    const read = readPhrase(readFileSync(join(import.meta.dir, "../../test/fixtures/pitch/rests.atex"), "utf8"), null)
    if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
    const { score } = read
    const audio = readWav(readFileSync(join(import.meta.dir, "../../test/fixtures/pitch/rests.wav")))
    const heard = listen(audio, SAMPLE_RATE, 0).flatMap((placement) =>
      placement.frame === undefined ? [] : [(placement.frame / SAMPLE_RATE - LEAD_SECONDS) * 1000],
    )
    const [first, ...rest] = score.masterBars.map(barTimeSignature)
    const rhythm = readTake(heard, { bpm: score.tempo, meters: [first!, ...rest], expectedDelayMs: 0, shift: 0 })
    const notes = await transcribe(audio, SAMPLE_RATE)
    const tab = takeTab(rhythm, onsetPitches(rhythm.onsetsMs, notes, { singleLine: false }))
    const tabbed = readPhrase(tab.tex!, null)
    if (!("score" in tabbed)) throw new Error(tabbed.problems.map((p) => p.message).join("; "))
    expect(barsWithRests(score)).toEqual([true, true, false, true, false, true])
    expect(barsWithRests(tabbed.score)).toEqual(barsWithRests(score))
  }, 120_000)
})
