import { describe, expect, it } from "bun:test"
import {
  ENVELOPE_FLOOR_DB,
  ENVELOPE_HZ,
  type Envelope,
  envelopeDb,
  EnvelopeBuilder,
  EMPTY_ENVELOPE,
} from "./envelope.ts"

const RATE = 48000
const pcm = (length: number, sampleRate: number, fill = 0) => new Float32Array(length).fill(fill)
const tone = (length: number, sampleRate: number, amplitude: number, hz = 440) =>
  Float32Array.from({ length }, (_, i) => amplitude * Math.sin((2 * Math.PI * hz * i) / sampleRate))
const put = (signal: Float32Array, at: number, sound: Float32Array) => {
  for (let i = 0; i < sound.length && at + i < signal.length; i++) if (at + i >= 0) signal[at + i]! += sound[i]!
}

describe("EnvelopeBuilder", () => {
  it("keeps loudness at 100 values a second on the click's clock, with the latency removed", () => {
    const startFrame = RATE * 2
    const latencyMs = 50
    const latencyFrames = (latencyMs / 1000) * RATE
    const base = startFrame + latencyFrames
    const signalStart = startFrame - RATE
    // A little past two seconds after the first beat, so 200 bins complete.
    const signalEnd = base + RATE * 2.01
    const signal = pcm(signalEnd - signalStart, RATE)
    // A sound in the count-in, ending in the same mic block that time 0 opens,
    // must not enter the first bin: the block is split at time 0.
    const blockStart = signalStart + Math.floor((base - signalStart) / 1024) * 1024
    expect(blockStart).toBeLessThan(base)
    put(signal, blockStart + 24 - signalStart, tone(base - (blockStart + 24) - 1, RATE, 0.5))
    // A clear sound at 500 ms on the click's clock, and a quiet one at 1.5 s.
    put(signal, base + RATE * 0.5 - signalStart, tone(RATE * 0.03, RATE, 0.25))
    put(signal, base + RATE * 1.5 - signalStart, tone(RATE * 0.03, RATE, 0.025))

    const builder = new EnvelopeBuilder(RATE, startFrame)
    let levels = ""
    let latencySet = false
    for (let start = signalStart; start < signalEnd; start += 1024) {
      const samples = signal.subarray(start - signalStart, Math.min(signal.length, start + 1024 - signalStart))
      // Blocks before the count-in ends arrive before the latency is known.
      levels += builder.push(samples, start)
      if (!latencySet && start + samples.length > startFrame + 1000) {
        levels += builder.setLatency(latencyMs)
        latencySet = true
      }
    }
    expect(latencySet).toBe(true)

    expect(levels.length).toBe(200)
    const db = envelopeDb({ rateHz: ENVELOPE_HZ, levels })
    // Time 0 is the first beat: the count-in sound's block is split there, so bin 0 stays silent.
    expect(db[0]).toBe(ENVELOPE_FLOOR_DB)
    const loudest = db.indexOf(Math.max(...db))
    expect(loudest).toBe(50)
    // A 0.25 amplitude sine is about -15 dBFS, 20 dB over the 0.025 one; 6-bit steps are under 1 dB.
    expect(db[50]!).toBeCloseTo(20 * Math.log10(0.25 / Math.SQRT2), 0)
    expect(db[50]! - db[150]!).toBeGreaterThan(19)
    expect(db[50]! - db[150]!).toBeLessThan(21)
  })

  it("keeps a sound at time 0 that arrived before the latency was known", () => {
    // Headphones and a short reported delay: time 0 has passed when the count-in's miss is known.
    const rate = 8000
    const startFrame = rate
    const latencyMs = 10
    const base = startFrame + (latencyMs / 1000) * rate
    const builder = new EnvelopeBuilder(rate, startFrame)
    const signal = pcm(rate * 0.1, rate)
    put(signal, base - startFrame, tone(rate * 0.01, rate, 0.25))
    expect(builder.push(signal, startFrame)).toBe("")
    const db = envelopeDb({ rateHz: ENVELOPE_HZ, levels: builder.setLatency(latencyMs) })
    expect(db[0]).toBeCloseTo(20 * Math.log10(0.25 / Math.SQRT2), 0)
  })

  it("keeps later sounds aligned after a dropped block, with silence in the gap", () => {
    const rate = 8000
    const startFrame = rate
    const latencyMs = 10
    const base = startFrame + (latencyMs / 1000) * rate
    const builder = new EnvelopeBuilder(rate, startFrame)
    builder.setLatency(latencyMs)
    const first = pcm(rate * 0.6, rate)
    put(first, Math.round(rate * 0.5), tone(rate * 0.03, rate, 0.25))
    let levels = builder.push(first, base)
    // Skip 300 ms of mic blocks, then a sound at 1 s on the click's clock.
    const afterGap = pcm(rate * 0.4, rate)
    put(afterGap, Math.round(rate * 0.1), tone(rate * 0.03, rate, 0.25))
    levels += builder.push(afterGap, base + Math.round(rate * 0.9))
    const db = envelopeDb({ rateHz: ENVELOPE_HZ, levels: levels + "A" })
    expect(db.indexOf(Math.max(...db))).toBe(50)
    expect(db[100]).toBeCloseTo(20 * Math.log10(0.25 / Math.SQRT2), 0)
    expect(db.slice(70, 90).every((value) => value === ENVELOPE_FLOOR_DB)).toBe(true)
  })

  it("stores a minute of loudness in about 6 KB of JSON, with no samples", () => {
    const rate = 8000
    const builder = new EnvelopeBuilder(rate, 0)
    builder.setLatency(0)
    // Sixty seconds plus one bin, so the last bin completes.
    const levels = builder.push(pcm(rate * 60 + rate / ENVELOPE_HZ, rate), 0)
    expect(levels.length).toBe(6000)
    const envelope: Envelope = { rateHz: ENVELOPE_HZ, levels }
    expect(Buffer.byteLength(JSON.stringify(envelope))).toBeLessThan(6144)
    expect(envelopeDb(envelope).every((value) => value === ENVELOPE_FLOOR_DB)).toBe(true)
    expect(envelopeDb(EMPTY_ENVELOPE)).toEqual([])
  })
})
