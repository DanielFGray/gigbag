import { afterEach, describe, expect, it } from "bun:test"
import { Deferred, Effect, Fiber, Stream } from "effect"
import { TestClock } from "effect/testing"
import { installFakeMic, makeFakeAudioContext, restoreAudio } from "../../test/fake-mic.ts"
import { ACCENT_GAIN, BEAT_GAIN, CLICK_ONSET_SECONDS, clickWaveform } from "./click.ts"
import { type Clicks, steadyClicks } from "./clicks.ts"
import { type ClickEvent, clickTrack } from "./engine.ts"
import { ENVELOPE_FLOOR_DB, envelopeDb } from "./envelope.ts"
import { Session, type SessionPlan } from "./session.ts"
import { mixClick, noise, SAMPLE_RATE } from "./synth.ts"
import { NEW_TAKE, takeStep } from "./take.ts"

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

  it("keeps a take's loudness envelope at 100 values a second on the click's clock, latency removed", async () => {
    const context = makeFakeAudioContext()
    let receive: ((event: { data: unknown }) => void) | null = null
    const ready = Deferred.makeUnsafe<void>()
    const port: { onmessage: ((event: { data: unknown }) => void) | null } = { onmessage: null }
    Object.defineProperty(port, "onmessage", {
      get: () => receive,
      set: (handler: ((event: { data: unknown }) => void) | null) => {
        receive = handler
        if (handler !== null) Deferred.doneUnsafe(ready, Effect.void)
      },
    })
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
    const track = { label: "fake mic", getSettings: () => ({}), stop: () => {} }
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: () => Promise.resolve({ getTracks: () => [track], getAudioTracks: () => [track] }) },
    })

    const events: Array<ClickEvent> = []
    const started = Deferred.makeUnsafe<SessionPlan>()
    const enough = Deferred.makeUnsafe<void>()
    let levels = 0
    await Effect.runPromise(
      Effect.gen(function* () {
        const fiber = yield* clickTrack({ clicks: steadyClicks(240, 2), listen: true }).pipe(
          Stream.runForEach((event) => {
            events.push(event)
            if (event._tag === "Started") return Deferred.succeed(started, event.plan)
            if (event._tag === "Envelope") {
              levels += event.levels.length
              if (levels >= 150) return Deferred.succeed(enough, undefined)
            }
            return Effect.void
          }),
          Effect.forkScoped,
        )
        const plan = yield* Deferred.await(started)
        yield* Deferred.await(ready)
        const latency = Math.round(0.05 * SAMPLE_RATE)
        const base = plan.startFrame + latency
        const signal = noise(Math.round(base + 2.2 * SAMPLE_RATE), 0.0005, 17)
        for (let beat = 0; beat < plan.countInBeats; beat++)
          mixClick(signal, Session.clickFrame(plan, beat) + latency, 0.5 * (beat % 2 === 0 ? ACCENT_GAIN : BEAT_GAIN))
        for (let i = 0; i < Math.round(0.03 * SAMPLE_RATE); i++)
          signal[Math.round(base + 0.5 * SAMPLE_RATE) + i]! += 0.25 * Math.sin((2 * Math.PI * 440 * i) / SAMPLE_RATE)
        for (let start = 0; start < signal.length; start += 1024)
          port.onmessage!({
            data: { start, samples: signal.subarray(start, Math.min(signal.length, start + 1024)) },
          })
        yield* Deferred.await(enough)
        yield* Fiber.interrupt(fiber)
      }).pipe(Effect.scoped),
    )

    const take = events.reduce(takeStep, NEW_TAKE)
    expect(levels).toBeGreaterThanOrEqual(150)
    expect(take.envelope.levels.length).toBeGreaterThanOrEqual(150)
    expect(take.envelope.levels.length).toBeLessThanOrEqual(220)
    expect(take.envelope.rateHz).toBe(100)
    const db = envelopeDb(take.envelope)
    expect(db[0]).toBe(ENVELOPE_FLOOR_DB)
    expect(db.indexOf(Math.max(...db))).toBe(50)
    expect(take.latencyMs).toBeCloseTo(50, 0)
  })

  it("keeps the envelope on the browser's reported delay when the count-in missed the click", async () => {
    // Headphones: the mic hears no click, so the browser's own estimate is the
    // only delay to remove. The envelope must still exist and stay aligned.
    const mic = installFakeMic()
    mic.context.outputLatency = 0.05
    const events: Array<ClickEvent> = []
    const started = Deferred.makeUnsafe<SessionPlan>()
    const enough = Deferred.makeUnsafe<void>()
    let levels = 0
    await Effect.runPromise(
      Effect.gen(function* () {
        const fiber = yield* clickTrack({ clicks: steadyClicks(240, 2), listen: true }).pipe(
          Stream.runForEach((event) => {
            events.push(event)
            if (event._tag === "Started") return Deferred.succeed(started, event.plan)
            if (event._tag === "Envelope") {
              levels += event.levels.length
              // Chunks of ten levels leave the last partial chunk undelivered;
              // 140 bins complete, so 130 is safely under it.
              if (levels >= 130) return Deferred.succeed(enough, undefined)
            }
            return Effect.void
          }),
          Effect.forkScoped,
        )
        const plan = yield* Deferred.await(started)
        yield* Deferred.await(mic.open)
        // Near-silence through the count-in, then a note at 0.5 s on the
        // click's clock, which the mic hears one reported delay after it
        // sounded.
        const base = plan.startFrame + Math.round(0.05 * SAMPLE_RATE)
        const soundAt = base + Math.round(0.5 * SAMPLE_RATE)
        const signal = noise(soundAt + SAMPLE_RATE, 0.0005, 17)
        for (let i = 0; i < Math.round(0.03 * SAMPLE_RATE); i++)
          signal[soundAt + i]! += 0.25 * Math.sin((2 * Math.PI * 440 * i) / SAMPLE_RATE)
        for (let start = 0; start < signal.length; start += 1024)
          mic.play(start, signal.subarray(start, Math.min(signal.length, start + 1024)))
        yield* Deferred.await(enough)
        yield* Fiber.interrupt(fiber)
      }).pipe(Effect.scoped),
    )

    const take = events.reduce(takeStep, NEW_TAKE)
    expect(take.missedClick).toBe(true)
    expect(take.latencyMs).toBeNull()
    expect(take.reportedLatencyMs).toBe(50)
    expect(take.envelope.levels.length).toBeGreaterThanOrEqual(130)
    const db = envelopeDb(take.envelope)
    // Time 0 sits where the browser's estimate puts it: the bins before the note are silence.
    expect(db[0]).toBe(ENVELOPE_FLOOR_DB)
    expect(db[49]).toBe(ENVELOPE_FLOOR_DB)
    expect(db.indexOf(Math.max(...db))).toBe(50)
  })
})
