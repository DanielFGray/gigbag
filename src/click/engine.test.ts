import { afterEach, describe, expect, it } from "bun:test"
import { Deferred, Effect, Fiber, Stream } from "effect"
import { TestClock } from "effect/testing"
import { installFakeMic, makeFakeAudioContext, restoreAudio } from "../../test/fake-mic.ts"
import { CLICK_ONSET_SECONDS, clickWaveform } from "./click.ts"
import type { Clicks } from "./clicks.ts"
import { clickTrack } from "./engine.ts"

const originalSetTimeout = globalThis.setTimeout
const originalClearTimeout = globalThis.clearTimeout

afterEach(() => {
  restoreAudio()
  globalThis.setTimeout = originalSetTimeout
  globalThis.clearTimeout = originalClearTimeout
})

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
    const mic = installFakeMic()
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
        yield* Deferred.await(mic.open)
        // The context's clock stands still, so the three clicks wait 150, 160 and 170 ms in turn.
        yield* TestClock.adjust("500 millis")
        yield* Deferred.await(lastBeat)
        yield* TestClock.adjust("1 minute")
        expect(mic.stopped).toBe(false)
        // A note played on the last beat still reaches the take.
        mic.play(0, new Float32Array(1024))
        yield* Deferred.await(captured)
        yield* Fiber.interrupt(fiber)
      }).pipe(Effect.scoped, Effect.provide(TestClock.layer())),
    )
    expect(mic.stopped).toBe(true)
    expect(mic.context.closed).toBe(true)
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
