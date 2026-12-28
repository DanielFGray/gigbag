import { BasicPitch } from "@spotify/basic-pitch"
import * as tf from "@tensorflow/tfjs"
import { setWasmPaths } from "@tensorflow/tfjs-backend-wasm"
import { transcribePitch } from "./pitch-notes.ts"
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
  const notes = await transcribePitch(basicPitch, request.samples, request.sampleRate, (value) =>
    post({ type: "progress", value }),
  )
  post({ type: "done", notes })
}
