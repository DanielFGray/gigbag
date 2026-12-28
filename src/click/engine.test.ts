import { afterEach, describe, expect, it } from "bun:test"
import { Deferred, Effect, Fiber, Stream } from "effect"
import { CLICK_ONSET_SECONDS, clickWaveform } from "./click.ts"
import type { Clicks } from "./clicks.ts"
import { clickTrack } from "./engine.ts"

const originalAudioContext = globalThis.AudioContext
const originalSetTimeout = globalThis.setTimeout
const originalClearTimeout = globalThis.clearTimeout
const originalWorkletNode = globalThis.AudioWorkletNode
const originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices")

afterEach(() => {
  globalThis.AudioContext = originalAudioContext
  globalThis.setTimeout = originalSetTimeout
  globalThis.clearTimeout = originalClearTimeout
  globalThis.AudioWorkletNode = originalWorkletNode
  if (originalMediaDevices) Object.defineProperty(navigator, "mediaDevices", originalMediaDevices)
  else Reflect.deleteProperty(navigator, "mediaDevices")
})

const makeFakeAudioContext = (sampleRate = 48000) => {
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

const finiteClicks = (beats: number, secondsPerBeat = 0.01): Clicks => ({
  countIn: { beats, beatsPerBar: 4, accents: [0], secondsPerBeat },
  startSeconds: beats * secondsPerBeat,
  clicks: [{ seconds: beats * secondsPerBeat, accent: true }],
})

describe("clickTrack", () => {
  it("terminates on a finite Clicks schedule after emitting all beats", async () => {
    const context = makeFakeAudioContext()
    globalThis.AudioContext = class {
      constructor() {
        return context
      }
    } as unknown as typeof AudioContext

    const list = await Effect.runPromise(
      clickTrack({ clicks: finiteClicks(2, 0.01), listen: false }).pipe(Stream.runCollect),
    )
    expect(list[0]?._tag).toBe("Started")
    expect(list.filter((e) => e._tag === "Beat").map((e) => e.beat)).toEqual([0, 1, 2])
    expect(context.closed).toBe(true)
  })

  it("ends a finite run only once its last click has sounded in full", async () => {
    const started = performance.now()
    let closedAt = 0
    const context = makeFakeAudioContext()
    Object.defineProperty(context, "currentTime", { get: () => (performance.now() - started) / 1000 })
    context.close = () => {
      closedAt = context.currentTime
      return Promise.resolve()
    }
    globalThis.AudioContext = class {
      constructor() {
        return context
      }
    } as unknown as typeof AudioContext

    const events = await Effect.runPromise(
      clickTrack({ clicks: finiteClicks(2, 0.01), listen: false }).pipe(Stream.runCollect),
    )
    const plan = events.find((e) => e._tag === "Started")!.plan
    const lastClick = plan.startFrame / plan.sampleRate
    const rest = clickWaveform(plan.sampleRate).length / plan.sampleRate - CLICK_ONSET_SECONDS
    // Timers never fire early by more than their millisecond rounding.
    expect(closedAt).toBeGreaterThanOrEqual(lastClick + rest - 0.002)
  })

  it("keeps the mic open after the last click of a finite run, until interrupted", async () => {
    const context = makeFakeAudioContext()
    let micStopped = false
    const port: { onmessage: ((event: { data: unknown }) => void) | null } = { onmessage: null }
    Object.assign(context, {
      audioWorklet: { addModule: () => Promise.resolve() },
      createMediaStreamSource: () => ({ connect: () => {} }),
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
    const track = { label: "fake mic", getSettings: () => ({}), stop: () => (micStopped = true) }
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: () => Promise.resolve({ getTracks: () => [track], getAudioTracks: () => [track] }) },
    })

    const lastBeat = Deferred.makeUnsafe<void>()
    const captured = Deferred.makeUnsafe<void>()
    await Effect.runPromise(
      Effect.gen(function* () {
        const fiber = yield* clickTrack({ clicks: finiteClicks(2, 0.01), listen: true }).pipe(
          Stream.runForEach((event) => {
            if (event._tag === "Beat" && event.beat === 2) return Deferred.succeed(lastBeat, undefined)
            if (event._tag === "Captured") return Deferred.succeed(captured, undefined)
            return Effect.void
          }),
          Effect.forkScoped,
        )
        yield* Deferred.await(lastBeat)
        yield* Effect.sleep("100 millis")
        expect(micStopped).toBe(false)
        // A note played on the last beat still reaches the take.
        port.onmessage!({ data: { start: 0, samples: new Float32Array(1024) } })
        yield* Deferred.await(captured)
        yield* Fiber.interrupt(fiber)
      }).pipe(Effect.scoped),
    )
    expect(micStopped).toBe(true)
    expect(context.closed).toBe(true)
  })

  it("emits a live pitch event from the captured mic blocks", async () => {
    const context = makeFakeAudioContext()
    const port: { onmessage: ((event: { data: unknown }) => void) | null } = { onmessage: null }
    const captureReady = Deferred.makeUnsafe<void>()
    Object.assign(context, {
      audioWorklet: { addModule: () => Promise.resolve() },
      createMediaStreamSource: () => ({
        connect: () => Deferred.doneUnsafe(captureReady, Effect.void),
      }),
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
    const track = { label: "fake mic", getSettings: () => ({}), stop: () => {} }
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: () => Promise.resolve({ getTracks: () => [track], getAudioTracks: () => [track] }) },
    })

    const started = Deferred.makeUnsafe<{ readonly startFrame: number; readonly sampleRate: number }>()
    const heard = Deferred.makeUnsafe<{ readonly atMs: number; readonly hz: number; readonly midi: number }>()
    await Effect.runPromise(
      Effect.gen(function* () {
        const fiber = yield* clickTrack({ clicks: finiteClicks(2, 0.01), listen: true }).pipe(
          Stream.runForEach((event) => {
            if (event._tag === "Started") return Deferred.succeed(started, event.plan)
            if (event._tag === "Pitch") return Deferred.succeed(heard, event.pitch)
            return Effect.void
          }),
          Effect.forkScoped,
        )
        const plan = yield* Deferred.await(started)
        yield* Deferred.await(captureReady)
        for (let block = 0; block < 3; block++) {
          const samples = Float32Array.from(
            { length: 1024 },
            (_, i) => 0.2 * Math.sin((2 * Math.PI * 440 * (block * 1024 + i)) / 48000),
          )
          port.onmessage!({ data: { start: plan.startFrame + block * 1024, samples } })
        }
        const pitch = yield* Deferred.await(heard)
        expect(pitch.atMs).toBeGreaterThan(0)
        expect(pitch.atMs).toBeLessThan(100)
        expect(pitch.hz).toBeCloseTo(440, 0)
        expect(pitch.midi).toBeCloseTo(69, 1)
        yield* Fiber.interrupt(fiber)
      }).pipe(Effect.scoped),
    )
  })

  it("clears pending beat timers when interrupted", async () => {
    const context = makeFakeAudioContext()
    globalThis.AudioContext = class {
      constructor() {
        return context
      }
    } as unknown as typeof AudioContext

    const beatTimerScheduled = Deferred.makeUnsafe<void>()
    const beatTimers = new Set<unknown>()
    const cleared = new Set<unknown>()
    globalThis.setTimeout = ((fn: () => void, ms?: number, ...args: Array<unknown>) => {
      const id = originalSetTimeout(
        () => {
          beatTimers.delete(id)
          fn()
        },
        ms,
        ...args,
      )
      // The first click waits 150 ms via Effect.sleep, then schedules its Beat timer ~300 ms ahead.
      if ((ms ?? 0) >= 250) {
        beatTimers.add(id)
        Deferred.doneUnsafe(beatTimerScheduled, Effect.void)
      }
      return id
    }) as typeof setTimeout
    globalThis.clearTimeout = ((id: Parameters<typeof clearTimeout>[0]) => {
      if (beatTimers.delete(id)) cleared.add(id)
      return originalClearTimeout(id)
    }) as typeof clearTimeout

    await Effect.runPromise(
      Effect.gen(function* () {
        const fiber = yield* clickTrack({ clicks: finiteClicks(2, 0.5), listen: false }).pipe(
          Stream.runDrain,
          Effect.forkScoped,
        )
        yield* Deferred.await(beatTimerScheduled)
        expect(beatTimers.size).toBeGreaterThan(0)
        yield* Fiber.interrupt(fiber)
      }).pipe(Effect.scoped),
    )
    expect(cleared.size).toBeGreaterThan(0)
    expect(beatTimers.size).toBe(0)
    expect(context.closed).toBe(true)
  })
})
