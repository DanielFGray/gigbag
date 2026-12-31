import { expect, test } from "bun:test"
import type { PitchNote } from "./pitch-notes.ts"
import { notesOnTakeClock, type PitchWorkerRequest, pcmWav, transcribeAudio } from "./take-pitch.ts"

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

test("transcribeAudio asks for the worker, model and wasm below the app's Vite base", async () => {
  const asked: Array<string> = []
  const originalWorker = globalThis.Worker
  const base = process.env.BASE_URL
  const page = location.href
  // The test DOM's page is about:blank, which no path resolves against.
  ;(window as unknown as { happyDOM: { setURL: (url: string) => void } }).happyDOM.setURL("https://example.com/sub/")
  globalThis.Worker = class {
    onmessage: ((event: { data: unknown }) => void) | null = null
    constructor(url: string) {
      asked.push(url)
    }
    postMessage(request: PitchWorkerRequest) {
      asked.push(request.modelUrl, request.wasmPath)
      queueMicrotask(() => this.onmessage!({ data: { type: "done", notes: [] } }))
    }
    terminate() {}
  } as unknown as typeof Worker
  process.env.BASE_URL = "/sub/"
  try {
    await transcribeAudio(new Float32Array(1), 48_000)
  } finally {
    globalThis.Worker = originalWorker
    ;(window as unknown as { happyDOM: { setURL: (url: string) => void } }).happyDOM.setURL(page)
    if (base === undefined) delete process.env.BASE_URL
    else process.env.BASE_URL = base
  }
  // The worker resolves a relative URL against its own file, so it gets the model and wasm URLs whole.
  expect(asked).toEqual([
    "/sub/gigbag/pitch-worker.js",
    "https://example.com/sub/gigbag/pitch/model/model.json",
    "https://example.com/sub/gigbag/pitch/wasm/",
  ])
})
