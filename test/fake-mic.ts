import { Deferred, Effect } from "effect"

const originalAudioContext = globalThis.AudioContext
const originalWorkletNode = globalThis.AudioWorkletNode
const originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices")

/** Puts the browser's own audio back. Call it after each test that replaced any. */
export const restoreAudio = () => {
  globalThis.AudioContext = originalAudioContext
  globalThis.AudioWorkletNode = originalWorkletNode
  if (originalMediaDevices) Object.defineProperty(navigator, "mediaDevices", originalMediaDevices)
  else Reflect.deleteProperty(navigator, "mediaDevices")
}

/** An AudioContext whose clock stands still and whose clicks make no sound. */
export const makeFakeAudioContext = (sampleRate = 48000) => {
  let closed = false
  return {
    get closed() {
      return closed
    },
    sampleRate,
    currentTime: 0,
    outputLatency: 0,
    baseLatency: 0,
    destination: {},
    resume: () => Promise.resolve(),
    close: () => {
      closed = true
      return Promise.resolve()
    },
    createBuffer: (_channels: number, length: number) => ({
      length,
      copyToChannel: () => {},
    }),
    createGain: () => ({
      gain: { value: 0 },
      connect: (next: unknown) => next,
    }),
    createBufferSource: () => ({
      buffer: null as unknown,
      connect: (next: unknown) => next,
      start: () => {},
    }),
  }
}

/** Installs a browser whose mic the test plays: `play` hands the engine one captured block once the mic is `open`. */
export const installFakeMic = () => {
  const context = makeFakeAudioContext()
  const port: { onmessage: ((event: { data: unknown }) => void) | null } = { onmessage: null }
  const open = Deferred.makeUnsafe<void>()
  const mic = { context, open, stopped: false, play }
  function play(start: number, samples: Float32Array) {
    port.onmessage!({ data: { start, samples } })
  }
  Object.assign(context, {
    audioWorklet: { addModule: () => Promise.resolve() },
    createMediaStreamSource: () => ({ connect: () => Deferred.doneUnsafe(open, Effect.void) }),
  })
  globalThis.AudioContext = class {
    constructor() {
      return context
    }
  } as unknown as typeof AudioContext
  globalThis.AudioWorkletNode = class {
    port = port
    connect() {}
    disconnect() {}
  } as unknown as typeof AudioWorkletNode
  const track = { label: "fake mic", getSettings: () => ({}), stop: () => (mic.stopped = true) }
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      getUserMedia: () => Promise.resolve({ getTracks: () => [track], getAudioTracks: () => [track] }),
      enumerateDevices: () => Promise.resolve([]),
    }),
  })
  return mic
}
