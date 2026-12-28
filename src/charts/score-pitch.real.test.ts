import { expect, test } from "bun:test"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { importer, Settings } from "@coderline/alphatab"
import { scoreOnsets } from "./score-onsets.ts"
import { alignTake } from "./score-align.ts"
import { attachPitches, gradePitch } from "./score-pitch.ts"
import type { PitchNote } from "./pitch-notes.ts"
import { notesOnTakeClock, pcmWav } from "./take-pitch.ts"

/**
 * Grades every recorded take in the real-take set (docs/design/score-practice.md,
 * "Sources"): set GIGBAG_TAKES to the folder `bun run record` wrote, with each
 * take's WAV, JSON sidecar and score file. Without the folder the set has not
 * been recorded yet, so the check skips (the storage decision in ts-e37e20).
 */
const takesDir = process.env.GIGBAG_TAKES
const hasTakes = takesDir !== undefined && existsSync(takesDir)

interface Sidecar {
  readonly format: string
  readonly track: number
  readonly bars: { readonly first: number; readonly last: number }
  readonly speed: number
  readonly verdict: string
  readonly click: {
    readonly startFrame: number
    readonly countIn: unknown
    readonly clickFrames: ReadonlyArray<number>
  }
  readonly latency: { readonly measuredMs: number | null; readonly reportedMs: number | null }
  readonly notesMs: ReadonlyArray<number>
  readonly audio: { readonly file: string; readonly sampleRate: number; readonly startFrame: number }
}

test.skipIf(!hasTakes)(
  "the real takes grade from their audio and written score",
  async () => {
    const { BasicPitch } = await import("@spotify/basic-pitch")
    const tf = await import("@tensorflow/tfjs")
    const { setWasmPaths } = await import("@tensorflow/tfjs-backend-wasm")
    const { createRequire } = await import("node:module")
    const { fileURLToPath } = await import("node:url")
    const { pitchNotesOf, resampleForPitch } = await import("./pitch-notes.ts")
    const require = createRequire(import.meta.url)
    const packageDir = (name: string) => join(require.resolve(`${name}/package.json`), "..")
    setWasmPaths(join(packageDir("@tensorflow/tfjs-backend-wasm"), "dist") + "/")
    if (!(await tf.setBackend("wasm"))) throw new Error("basic-pitch needs the wasm backend")
    await tf.ready()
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

    const names = readdirSync(takesDir!)
      .filter((name) => name.endsWith(".json"))
      .map((name) => name.slice(0, -".json".length))
    expect(names.length).toBeGreaterThan(0)
    for (const name of names) {
      const sidecar = JSON.parse(readFileSync(join(takesDir!, `${name}.json`), "utf8")) as Sidecar
      expect(sidecar.format).toBe("gigbag-take/2")
      const scoreFile = readdirSync(takesDir!).find(
        (file) => file.startsWith(`${name}.`) && !file.endsWith(".json") && !file.endsWith(".wav"),
      )
      expect(scoreFile, `${name} has its score`).toBeDefined()
      const score = importer.ScoreLoader.loadScoreFromBytes(
        new Uint8Array(readFileSync(join(takesDir!, scoreFile!))),
        new Settings(),
      )
      const onsets = scoreOnsets(score, { track: sidecar.track, bars: sidecar.bars, speed: sidecar.speed })
      const audioBytes = readFileSync(join(takesDir!, sidecar.audio.file))
      const wav = pcmWav(audioBytes.buffer.slice(audioBytes.byteOffset, audioBytes.byteOffset + audioBytes.byteLength))
      const frames: Array<number[]> = []
      const modelOnsets: Array<number[]> = []
      const contours: Array<number[]> = []
      await transcribeModel.evaluateModel(
        resampleForPitch(wav.samples, wav.sampleRate),
        (f, o, c) => {
          for (const row of f) frames.push(row)
          for (const row of o) modelOnsets.push(row)
          for (const row of c) contours.push(row)
        },
        () => {},
      )
      const latencyMs = sidecar.latency.measuredMs
      expect(latencyMs, `${name} measured its latency`).not.toBeNull()
      const notes: ReadonlyArray<PitchNote> = notesOnTakeClock(
        pitchNotesOf(frames, modelOnsets, contours),
        {
          audioStartFrame: sidecar.audio.startFrame,
          click: { startFrame: sidecar.click.startFrame },
          latency: { measuredMs: latencyMs },
        },
        wav.sampleRate,
      )
      const played = sidecar.notesMs.map((atMs) => atMs - latencyMs!)
      const alignment = alignTake(attachPitches(played, notes), onsets)
      const grades = gradePitch(alignment, notes)
      expect(grades).toHaveLength(onsets.length)
      alignment.onsets.forEach((onset, i) => {
        if (onset.status === "played") expect(["right", "wrong"]).toContain(grades[i]!.verdict)
        else expect(grades[i]).toBeNull()
      })
      expect(() => JSON.stringify(grades)).not.toThrow()
    }
  },
  300_000,
)
