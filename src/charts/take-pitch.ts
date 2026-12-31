import { servedPath } from "../index.ts"
import type { RecordedTake } from "../click/recording.ts"
import type { PitchNote } from "./pitch-notes.ts"

export const PITCH_WORKER_PATH = "/gigbag/pitch-worker.js"
export const PITCH_MODEL_PATH = "/gigbag/pitch/model/model.json"
export const PITCH_WASM_PATH = "/gigbag/pitch/wasm/"

export interface TranscribeOptions {
  readonly workerUrl?: string
  readonly modelUrl?: string
  readonly wasmPath?: string
  readonly onProgress?: (fraction: number) => void
}

export interface PitchWorkerRequest {
  readonly samples: Float32Array
  readonly sampleRate: number
  readonly modelUrl: string
  readonly wasmPath: string
}

export type PitchWorkerMessage =
  | { readonly type: "progress"; readonly value: number }
  | { readonly type: "done"; readonly notes: ReadonlyArray<PitchNote> }
  | { readonly type: "error"; readonly message: string }

/** Transcribes mono audio; note times count from the start of `samples`, in ms. */
export async function transcribeAudio(
  samples: Float32Array,
  sampleRate: number,
  options: TranscribeOptions = {},
): Promise<ReadonlyArray<PitchNote>> {
  const worker = new Worker(options.workerUrl ?? servedPath(PITCH_WORKER_PATH), { type: "module" })
  // The worker resolves a relative URL against its own file, not the page, so the defaults go to it whole.
  const served = (path: `/${string}`) => new URL(servedPath(path), location.href).href
  const request: PitchWorkerRequest = {
    samples: samples.slice(),
    sampleRate,
    modelUrl: options.modelUrl ?? served(PITCH_MODEL_PATH),
    wasmPath: options.wasmPath ?? served(PITCH_WASM_PATH),
  }
  return new Promise((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<PitchWorkerMessage>) => {
      const message = event.data
      if (message.type === "progress") options.onProgress?.(message.value)
      else if (message.type === "done") {
        worker.terminate()
        resolve(message.notes)
      } else {
        worker.terminate()
        reject(new Error(message.message))
      }
    }
    worker.onerror = (event) => {
      worker.terminate()
      reject(new Error(event.message || "The pitch worker failed."))
    }
    worker.postMessage(request, [request.samples.buffer])
  })
}

/** The clock facts a recorded take gives, which place its notes on the click clock. */
export interface ClockedTake {
  readonly audioStartFrame: number
  readonly click: { readonly startFrame: number }
  readonly latency: { readonly measuredMs: number | null }
}

/**
 * Transcribes a recorded take with basic-pitch in a browser module worker
 * (docs/design/score-practice.md, "Pitch") and puts its note times on the
 * take's click clock, after the measured latency, like an aligned onset's
 * `playedMs`. The model and wasm files are served under `/gigbag/pitch/`, and
 * the worker at `/gigbag/pitch-worker.js`, by the kit's Vite plugin, both
 * below the app's Vite `base`. The
 * take's WAV is the mono 16-bit PCM `TakeRecorder` writes. Nothing here runs
 * on a server: it touches `Worker` only when called in the browser.
 */
export async function transcribeTake(
  take: Pick<RecordedTake, "audio" | "sampleRate"> & ClockedTake,
  options: TranscribeOptions = {},
): Promise<ReadonlyArray<PitchNote>> {
  const pcm = pcmWav(await take.audio.arrayBuffer())
  const notes = await transcribeAudio(pcm.samples, pcm.sampleRate, options)
  return notesOnTakeClock(notes, take, pcm.sampleRate)
}

/** Moves note times from the start of the audio to the take's click clock after latency, like `playedMs`. */
export function notesOnTakeClock(
  notes: ReadonlyArray<PitchNote>,
  take: ClockedTake,
  sampleRate: number,
): ReadonlyArray<PitchNote> {
  const latencyMs = take.latency.measuredMs ?? 0
  const shiftMs = ((take.audioStartFrame - take.click.startFrame) / sampleRate) * 1000 - latencyMs
  return notes.map((note) => ({ ...note, atMs: note.atMs + shiftMs }))
}

/** The mono samples and sample rate of a 16-bit PCM WAV file. */
export function pcmWav(buffer: ArrayBuffer): { readonly samples: Float32Array; readonly sampleRate: number } {
  const view = new DataView(buffer)
  let sampleRate = 0
  let channels = 1
  let bits = 16
  for (let pos = 12; pos + 8 <= buffer.byteLength;) {
    const id = String.fromCharCode(
      view.getUint8(pos),
      view.getUint8(pos + 1),
      view.getUint8(pos + 2),
      view.getUint8(pos + 3),
    )
    const size = view.getUint32(pos + 4, true)
    if (id === "fmt ") {
      if (view.getUint16(pos + 8, true) !== 1) throw new Error("The take is not PCM audio.")
      channels = view.getUint16(pos + 10, true)
      sampleRate = view.getUint32(pos + 12, true)
      bits = view.getUint16(pos + 22, true)
    } else if (id === "data") {
      if (bits !== 16) throw new Error("The take is not 16-bit PCM audio.")
      const frames = Math.floor(size / (2 * channels))
      const samples = new Float32Array(frames)
      for (let i = 0; i < frames; i++) {
        let sum = 0
        for (let channel = 0; channel < channels; channel++) {
          sum += view.getInt16(pos + 8 + (i * channels + channel) * 2, true)
        }
        samples[i] = sum / channels / 32768
      }
      return { samples, sampleRate }
    }
    pos += 8 + size + (size % 2)
  }
  throw new Error("The take has no audio data.")
}
