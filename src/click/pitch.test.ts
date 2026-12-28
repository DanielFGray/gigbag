import { describe, expect, test } from "bun:test"
import { PitchTracker, type PitchReading } from "./pitch.ts"
import { mix, mixClick, noise, pluck, SAMPLE_RATE } from "./synth.ts"

const GUITAR_OPEN_HZ = [82.41, 110, 146.83, 196, 246.94, 329.63]
const RATES = [48_000, 44_100]
/** How soon a new note must read right. */
const ANSWER_SECONDS = 0.05

const tone = (sampleRate: number, hz: number, seconds: number): Float32Array =>
  Float32Array.from(
    { length: Math.round(sampleRate * seconds) },
    (_, i) => 0.2 * Math.sin((2 * Math.PI * hz * i) / sampleRate),
  )

const listen = (
  signal: Float32Array,
  sampleRate: number,
  { block = 128, tracker = new PitchTracker(sampleRate), start = 0 } = {},
): Array<PitchReading> => {
  const readings: Array<PitchReading> = []
  for (let i = 0; i < signal.length; i += block)
    readings.push(...tracker.push(signal.subarray(i, i + block), start + i))
  return readings
}

const centsOff = (reading: PitchReading | undefined, hz: number): number =>
  reading === undefined ? Infinity : Math.abs(1200 * Math.log2(reading.hz / hz))

/** The newest reading ANSWER_SECONDS after `sound` starts, over room noise; none if the sound itself gave none by then. */
const answer = (sound: Float32Array, sampleRate: number): PitchReading | undefined => {
  const lead = Math.round(sampleRate * 0.2053)
  const signal = noise(lead + Math.floor(sampleRate * ANSWER_SECONDS), 0.001, 5)
  mix(signal, sound, lead)
  return listen(signal, sampleRate)
    .filter(({ frame }) => frame > lead)
    .at(-1)
}

describe("PitchTracker", () => {
  test("reads a tone within 5 cents and a plucked string on its note, 50 ms after it starts", () => {
    for (const rate of RATES) {
      for (const hz of [...GUITAR_OPEN_HZ, 440, 880])
        expect(centsOff(answer(tone(rate, hz, 0.1), rate), hz), `${hz} Hz tone at ${rate}`).toBeLessThan(5)
      // The synthetic string's period is a whole number of samples, so it sounds up to a third of a semitone off.
      for (const hz of GUITAR_OPEN_HZ)
        expect(centsOff(answer(pluck(rate, hz, 11), rate), hz), `${hz} Hz pluck at ${rate}`).toBeLessThan(35)
    }
  })

  test("reads a new note 50 ms after it replaces another", () => {
    const change = SAMPLE_RATE * 0.2
    const signal = new Float32Array(change + SAMPLE_RATE * ANSWER_SECONDS)
    mix(signal, tone(SAMPLE_RATE, 220, 0.2), 0)
    mix(signal, tone(SAMPLE_RATE, 330, 0.1), change)
    const newest = listen(signal, SAMPLE_RATE).at(-1)
    expect(newest!.frame).toBeGreaterThan(change)
    expect(centsOff(newest, 330)).toBeLessThan(20)
  })

  test("hears no pitch in silence, room noise or the click", () => {
    for (const rate of RATES) {
      expect(listen(new Float32Array(rate / 2), rate)).toEqual([])
      const room = noise(rate * 2, 0.001, 4)
      for (const seconds of [0.3, 0.9, 1.5]) mixClick(room, Math.round(seconds * rate), 0.8, rate)
      expect(listen(room, rate)).toEqual([])
    }
  })

  test("hears a low C2, and no pitch in mains hum below it", () => {
    for (const rate of RATES) {
      expect(centsOff(listen(tone(rate, 65.41, 0.1), rate).at(-1), 65.41), `C2 at ${rate}`).toBeLessThan(5)
      for (const hz of [50, 60, 62, 64]) expect(listen(tone(rate, hz, 0.2), rate), `${hz} Hz at ${rate}`).toEqual([])
    }
  })

  test("gives the same readings whatever the mic block size", () => {
    const signal = noise(SAMPLE_RATE, 0.001, 4)
    mix(signal, pluck(SAMPLE_RATE, 110, 1), SAMPLE_RATE * 0.1)
    const readings = listen(signal, SAMPLE_RATE, { block: 128 })
    expect(readings.length).toBeGreaterThan(20)
    expect(listen(signal, SAMPLE_RATE, { block: 1024 })).toEqual(readings)
  })

  test("starts afresh after a gap in the mic stream", () => {
    const tracker = new PitchTracker(SAMPLE_RATE)
    expect(listen(tone(SAMPLE_RATE, 220, 0.1), SAMPLE_RATE, { tracker }).length).toBeGreaterThan(0)
    const after = tone(SAMPLE_RATE, 330, 0.1)
    const fresh = listen(after, SAMPLE_RATE, { start: SAMPLE_RATE })
    expect(fresh.length).toBeGreaterThan(0)
    expect(listen(after, SAMPLE_RATE, { tracker, start: SAMPLE_RATE })).toEqual(fresh)
  })
})
