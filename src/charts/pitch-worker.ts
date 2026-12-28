import { BasicPitch } from "@spotify/basic-pitch"
import * as tf from "@tensorflow/tfjs"
import { setWasmPaths } from "@tensorflow/tfjs-backend-wasm"
import { pitchNotesOf, resampleForPitch } from "./pitch-notes.ts"
import type { PitchWorkerMessage, PitchWorkerRequest } from "./take-pitch.ts"

/**
 * The module worker that runs basic-pitch over a finished take. It runs the
 * TensorFlow wasm backend only (the cpu backend takes minutes); the kit's Vite
 * plugin bundles this file and serves its model and wasm files under
 * `/gigbag/pitch/`. One request per worker; the client terminates it when done.
 */
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<PitchWorkerRequest>) => void) | null
  postMessage: (message: PitchWorkerMessage) => void
}

const post = (message: PitchWorkerMessage) => scope.postMessage(message)

scope.onmessage = (event) => {
  void run(event.data).catch((error: unknown) => {
    post({ type: "error", message: String(error instanceof Error ? (error.stack ?? error.message) : error) })
  })
}

async function run(request: PitchWorkerRequest): Promise<void> {
  setWasmPaths(request.wasmPath)
  if (!(await tf.setBackend("wasm"))) throw new Error("basic-pitch needs the TensorFlow wasm backend.")
  await tf.ready()
  const model = await tf.loadGraphModel(request.modelUrl)
  const basicPitch = new BasicPitch(Promise.resolve(model))
  const audio = resampleForPitch(request.samples, request.sampleRate)
  const frames: Array<number[]> = []
  const onsets: Array<number[]> = []
  const contours: Array<number[]> = []
  await basicPitch.evaluateModel(
    audio,
    (frameChunk, onsetChunk, contourChunk) => {
      for (const row of frameChunk) frames.push(row)
      for (const row of onsetChunk) onsets.push(row)
      for (const row of contourChunk) contours.push(row)
    },
    (value) => post({ type: "progress", value }),
  )
  post({ type: "done", notes: pitchNotesOf(frames, onsets, contours) })
}
