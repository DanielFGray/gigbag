import { afterEach, describe, expect, it } from "bun:test"
import { Effect, Stream } from "effect"
import { CAPTURE_WORKLET_PATH } from "./capture-worklet.ts"
import { steadyClicks } from "./clicks.ts"
import { clickTrack } from "./engine.ts"

const originalAudioContext = globalThis.AudioContext
const originalMediaDevices = navigator.mediaDevices

afterEach(() => {
  globalThis.AudioContext = originalAudioContext
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: originalMediaDevices })
})

async function captureWorkletUrl(workletUrl?: string): Promise<string | undefined> {
  let loadedUrl: string | undefined
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: () =>
        Promise.resolve({
          getAudioTracks: () => [{ label: "Fake mic", getSettings: () => ({}) }],
          getTracks: () => [{ stop: () => {} }],
        }),
    },
  })
  globalThis.AudioContext = class {
    sampleRate = 48000
    currentTime = 0
    outputLatency = 0
    baseLatency = 0
    destination = {}
    audioWorklet = {
      addModule: (url: string) => {
        loadedUrl = url
        // Fail after recording URL so the stream terminates cleanly without needing AudioWorkletNode.
        return Promise.reject(new Error("stop"))
      },
    }
    resume = () => Promise.resolve()
    close = () => Promise.resolve()
  } as unknown as typeof AudioContext

  await Effect.runPromise(
    clickTrack({
      clicks: steadyClicks(120, 4),
      listen: true,
      ...(workletUrl === undefined ? {} : { workletUrl }),
    }).pipe(
      Stream.takeUntil((event) => event._tag === "Failed"),
      Stream.runDrain,
    ),
  )
  return loadedUrl
}

describe("clickTrack workletUrl", () => {
  it("defaults to CAPTURE_WORKLET_PATH", async () => {
    expect(await captureWorkletUrl()).toBe(CAPTURE_WORKLET_PATH)
  })

  it("loads a caller-supplied workletUrl for subpath-deployed apps", async () => {
    expect(await captureWorkletUrl("/studio/gigbag/capture-worklet.js")).toBe("/studio/gigbag/capture-worklet.js")
  })
})
