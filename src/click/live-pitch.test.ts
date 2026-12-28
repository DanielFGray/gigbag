import { expect, test } from "bun:test"
import { KEPT_READINGS, PitchFeed } from "./live-pitch.ts"

// A low rate keeps half a minute of audio quick to track.
const RATE = 8000
const START_FRAME = 20_000
const plan = { sampleRate: RATE, firstClick: 4000, framesPerBeat: 4000, countInBeats: 4, startFrame: START_FRAME }

/** A feed on a run, and `play`, which gives it `seconds` of a tone at `hz` (0 is silence) following on from the last. */
const running = () => {
  const feed = new PitchFeed()
  feed.hear({ _tag: "Started", plan })
  let frame = START_FRAME
  const play = (hz: number, seconds: number) => {
    for (const end = frame + seconds * RATE; frame < end; frame += 160) {
      const samples = Float32Array.from(
        { length: 160 },
        (_, i) => 0.2 * Math.sin((2 * Math.PI * hz * (frame + i)) / RATE),
      )
      feed.hear({ _tag: "Captured", start: frame, samples })
    }
  }
  return { feed, play }
}

test("tracks the pitch only while something reads it, on the run's clock", () => {
  const { feed, play } = running()
  play(110, 1)
  expect(feed.getReadings()).toEqual([])
  const unsubscribe = feed.subscribe(() => {})
  play(110, 1)
  const readings = feed.getReadings()
  // The first reading comes once the tracker's history has filled, a second into the run.
  expect(readings[0]!.atMs).toBeGreaterThan(1000)
  expect(readings[0]!.atMs).toBeLessThan(1050)
  expect(readings[0]!.midi).toBeCloseTo(45, 1)
  unsubscribe()
  play(110, 1)
  expect(feed.getReadings()).toBe(readings)
})

test("a pitch stops sounding soon after the sound does, and at once when the run ends; its readings stay", () => {
  const { feed, play } = running()
  let calls = 0
  feed.subscribe(() => calls++)
  play(110, 0.5)
  expect(feed.getSounding()?.midi).toBeCloseTo(45, 1)
  // A string dying away drops readings for a moment; the tuner holds on.
  play(0, 0.1)
  expect(feed.getSounding()).not.toBeNull()
  calls = 0
  play(0, 0.4)
  expect(feed.getSounding()).toBeNull()
  expect(calls).toBeGreaterThan(0)

  for (const stop of [() => feed.end(), () => feed.hear({ _tag: "Failed", reason: "the mic went away" })]) {
    feed.hear({ _tag: "Started", plan })
    play(110, 0.5)
    expect(feed.getSounding()).not.toBeNull()
    stop()
    expect(feed.getSounding()).toBeNull()
    // A block still on its way when the run ended brings nothing back.
    play(110, 0.5)
    expect(feed.getSounding()).toBeNull()
  }
  expect(feed.getReadings().length).toBeGreaterThan(0)
})

test("a long session keeps the newest readings and drops the rest", () => {
  const { feed, play } = running()
  feed.subscribe(() => {})
  play(110, 32)
  const readings = feed.getReadings()
  expect(readings).toHaveLength(KEPT_READINGS)
  // One every 10 ms, up to the end of the 32 s.
  expect(readings.at(-1)!.atMs).toBeGreaterThan(31_980)
  expect(readings.at(-1)!.atMs - readings[0]!.atMs).toBeCloseTo((KEPT_READINGS - 1) * 10, 5)
})
