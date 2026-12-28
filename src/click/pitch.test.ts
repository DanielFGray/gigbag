import { describe, expect, test } from "bun:test"
import { PitchTracker, type PitchReading } from "./pitch.ts"
import { mix, mixClick, noise, pluck, SAMPLE_RATE } from "./synth.ts"

const LOW_E_HZ = 82.41
const GUITAR_OPEN_HZ = [LOW_E_HZ, 110, 146.83, 196, 246.94, 329.63]
const RATES = [48_000, 44_100]
/** The frames the capture worklet sends at once: a reading reaches the page when its block ends. */
const WORKLET_BLOCK = 1024
/** How soon after it starts a new note must read right. */
const ANSWER_SECONDS = 0.065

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

/** Infinity without a reading, so that no reading is never close enough. */
const centsOff = (reading: PitchReading | undefined, hz: number): number =>
  reading === undefined ? Infinity : Math.abs(reading.midi - 69 - 12 * Math.log2(hz / 440)) * 100

/**
 * How far off the tracker is ANSWER_SECONDS after `sound` starts, over room noise or over `before`. The low E is the
 * slowest, so it takes the worst of eight starts spread over a worklet block, as a player's note may fall anywhere in
 * one. The other notes start with a block.
 */
const answerCentsOff = (
  sound: Float32Array,
  hz: number,
  sampleRate: number,
  before: Float32Array = new Float32Array(0),
): number =>
  Math.max(
    ...Array.from({ length: hz === LOW_E_HZ ? 8 : 1 }, (_, i) => {
      const lead = 2 * WORKLET_BLOCK + (i * WORKLET_BLOCK) / 8
      const arrived = Math.floor((lead + sampleRate * ANSWER_SECONDS) / WORKLET_BLOCK) * WORKLET_BLOCK
      const signal = noise(arrived, 0.001, 5)
      mix(signal, before.subarray(0, lead), 0)
      mix(signal, sound, lead)
      const newest = listen(signal, sampleRate, { block: WORKLET_BLOCK }).at(-1)
      return centsOff(newest !== undefined && newest.frame > lead ? newest : undefined, hz)
    }),
  )

describe("PitchTracker", () => {
  test("reads a tone within 5 cents and a plucked string on its note, 65 ms after it starts", () => {
    for (const rate of RATES) {
      for (const hz of [...GUITAR_OPEN_HZ, 440, 880])
        expect(answerCentsOff(tone(rate, hz, 0.1), hz, rate), `${hz} Hz tone at ${rate}`).toBeLessThan(5)
      // The synthetic string's period is a whole number of samples, so it sounds up to a third of a semitone off.
      for (const hz of GUITAR_OPEN_HZ)
        expect(answerCentsOff(pluck(rate, hz, 11), hz, rate), `${hz} Hz pluck at ${rate}`).toBeLessThan(35)
    }
  })

  test("reads a new note 65 ms after it replaces another", () => {
    for (const rate of RATES)
      for (const [from, to] of [
        [220, 330],
        [110, LOW_E_HZ],
      ] as const)
        expect(
          answerCentsOff(tone(rate, to, 0.1), to, rate, tone(rate, from, 0.1)),
          `${from} to ${to} Hz at ${rate}`,
        ).toBeLessThan(20)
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
