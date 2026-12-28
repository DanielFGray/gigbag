import { describe, expect, test } from "bun:test"
import { PitchTracker, type PitchReading } from "./pitch.ts"
import { mix, mixClick, noise, pluck, SAMPLE_RATE } from "./synth.ts"

const GUITAR_OPEN_HZ = [82.41, 110, 146.83, 196, 246.94, 329.63]

const tone = (sampleRate: number, hz: number): Float32Array =>
  Float32Array.from(
    { length: Math.round(sampleRate * 0.5) },
    (_, i) => 0.2 * Math.sin((2 * Math.PI * hz * i) / sampleRate),
  )

/** A 0.5 s note mixed over room noise after a lead longer than the window. */
const overNoise = (sound: Float32Array, sampleRate: number, leadSeconds: number) => {
  const lead = Math.round(sampleRate * leadSeconds)
  const signal = noise(lead + sound.length + Math.round(sampleRate * 0.1), 0.001, 5)
  mix(signal, sound, lead)
  return { signal, lead }
}

const listen = (signal: Float32Array, sampleRate: number, block = 128): Array<PitchReading> => {
  const tracker = new PitchTracker(sampleRate)
  const readings: Array<PitchReading> = []
  for (let i = 0; i < signal.length; i += block) readings.push(...tracker.push(signal.subarray(i, i + block), i))
  return readings
}

const cents = (hz: number, expected: number): number => 1200 * Math.log2(hz / expected)

/** The last reading in the first 50 ms after the note starts. */
const answeredBy = (signal: Float32Array, sampleRate: number, lead: number): PitchReading => {
  const readings = listen(signal, sampleRate).filter(
    (reading) => reading.frame >= lead && reading.frame <= lead + sampleRate * 0.05,
  )
  expect(readings.length, `answered within 50 ms of frame ${lead}`).toBeGreaterThan(0)
  return readings.at(-1)!
}

describe("PitchTracker", () => {
  test("tracks pure tones within 5 cents and answers within 50 ms at 48 and 44.1 kHz", () => {
    for (const sampleRate of [SAMPLE_RATE, 44100]) {
      for (const hz of [...GUITAR_OPEN_HZ, 440, 880]) {
        const { signal, lead } = overNoise(tone(sampleRate, hz), sampleRate, 0.2053)
        const reading = answeredBy(signal, sampleRate, lead)
        expect(Math.abs(cents(reading.hz, hz)), `${hz} Hz read ${reading.hz.toFixed(2)} Hz`).toBeLessThan(5)
        expect(reading.clarity).toBeGreaterThan(0.8)
      }
    }
  })

  test("tracks plucked strings, including their harmonic attack, without an octave error", () => {
    for (const sampleRate of [SAMPLE_RATE, 44100]) {
      for (const hz of GUITAR_OPEN_HZ) {
        const { signal, lead } = overNoise(pluck(sampleRate, hz, 11), sampleRate, 0.2053)
        const reading = answeredBy(signal, sampleRate, lead)
        expect(Math.abs(cents(reading.hz, hz)), `${hz} Hz pluck read ${reading.hz.toFixed(2)} Hz`).toBeLessThan(35)
      }
    }
  })

  test("reports no pitch for silence, room noise or the click's high tone", () => {
    for (const sampleRate of [SAMPLE_RATE, 44100]) {
      expect(listen(new Float32Array(sampleRate), sampleRate)).toEqual([])
      for (const seed of [1, 2, 3]) expect(listen(noise(sampleRate * 2, 0.001, seed), sampleRate)).toEqual([])
      const withClicks = noise(sampleRate * 3, 0.001, 4)
      for (let beat = 0; beat < 4; beat++) mixClick(withClicks, Math.round((0.3 + beat * 0.6) * sampleRate), 0.8)
      expect(listen(withClicks, sampleRate)).toEqual([])
    }
  })

  test("answers a pitch change within 50 ms of the new note", () => {
    const sampleRate = SAMPLE_RATE
    const first = tone(sampleRate, 220)
    const second = tone(sampleRate, 330)
    const lead = Math.round(sampleRate * 0.1)
    const change = lead + first.length
    const signal = new Float32Array(change + second.length + Math.round(sampleRate * 0.1))
    mix(signal, first, lead)
    mix(signal, second, change)
    const readings = listen(signal, sampleRate)
    const after = readings.find((reading) => reading.frame >= change + sampleRate * 0.05)
    expect(after).toBeDefined()
    expect(Math.abs(cents(after!.hz, 330)), `read ${after!.hz.toFixed(2)} Hz after the change`).toBeLessThan(20)
  })

  test("gives the same readings whatever the mic block size", () => {
    const sampleRate = SAMPLE_RATE
    const signal = noise(Math.round(sampleRate * 3.2), 0.001, 4)
    mix(signal, pluck(sampleRate, 110, 1), Math.round(sampleRate * 0.3))
    mix(signal, pluck(sampleRate, 440, 2), Math.round(sampleRate * 1.4))
    const in128 = listen(signal, sampleRate, 128)
    const in1024 = listen(signal, sampleRate, 1024)
    expect(in128.length).toBeGreaterThan(20)
    expect(in1024).toEqual(in128)
  })

  test("starts afresh after a gap in the mic stream", () => {
    const sampleRate = SAMPLE_RATE
    const tracker = new PitchTracker(sampleRate)
    const before = overNoise(tone(sampleRate, 220), sampleRate, 0.2053)
    expect(listenThrough(tracker, before.signal, 0).length).toBeGreaterThan(0)
    const afterStart = before.signal.length + sampleRate
    const readings = listenThrough(tracker, tone(sampleRate, 330), afterStart)
    expect(readings.length).toBeGreaterThan(0)
    expect(readings[0]!.frame).toBeGreaterThanOrEqual(afterStart + sampleRate * 0.03)
    expect(Math.abs(cents(readings.at(-1)!.hz, 330))).toBeLessThan(5)
  })
})

const listenThrough = (tracker: PitchTracker, signal: Float32Array, start: number): Array<PitchReading> => {
  const readings: Array<PitchReading> = []
  for (let i = 0; i < signal.length; i += 128) readings.push(...tracker.push(signal.subarray(i, i + 128), start + i))
  return readings
}
