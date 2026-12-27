import { afterEach, describe, expect, it } from "bun:test"
import { Deferred, Effect, Fiber, Stream } from "effect"
import type { Clicks } from "./clicks.ts"
import { clickTrack } from "./engine.ts"

const originalAudioContext = globalThis.AudioContext
const originalSetTimeout = globalThis.setTimeout
const originalClearTimeout = globalThis.clearTimeout

afterEach(() => {
  globalThis.AudioContext = originalAudioContext
  globalThis.setTimeout = originalSetTimeout
  globalThis.clearTimeout = originalClearTimeout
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
  countIn: { beats, beatsPerBar: 4, secondsPerBeat },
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
