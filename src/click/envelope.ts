/**
 * A take's loudness envelope: one level each 10 ms on the click's clock (time
 * 0 is the first beat after the count-in as the player heard it, with the
 * speaker-to-mic latency removed). A level is the RMS of its window in dBFS
 * from ENVELOPE_FLOOR_DB to 0, quantised to 6 bits and stored as one base64url
 * character, so a minute is 6000 bytes. It is a loudness trace, not audio, and
 * cannot be played back.
 */
export const ENVELOPE_HZ = 100
export const ENVELOPE_INTERVAL_MS = 1000 / ENVELOPE_HZ
export const ENVELOPE_FLOOR_DB = -60

/** One base64url character per level, from 0 (-60 dBFS or quieter) to 63 (0 dBFS). */
const LEVELS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
const MAX_LEVEL = LEVELS.length - 1

/** A take's mic loudness, JSON-serializable and plain data. */
export interface Envelope {
  readonly rateHz: typeof ENVELOPE_HZ
  /**
   * One base64url character per 10 ms, oldest first: A is silence or quieter
   * than ENVELOPE_FLOOR_DB, and _ is 0 dBFS.
   */
  readonly levels: string
}

export const EMPTY_ENVELOPE: Envelope = { rateHz: ENVELOPE_HZ, levels: "" }

/** The envelope's levels as dBFS, one per ENVELOPE_INTERVAL_MS. */
export const envelopeDb = (envelope: Envelope): Array<number> =>
  Array.from(envelope.levels, (char) => {
    const level = Math.max(0, LEVELS.indexOf(char))
    return ENVELOPE_FLOOR_DB + (level / MAX_LEVEL) * -ENVELOPE_FLOOR_DB
  })

/**
 * Builds an Envelope from the mic's blocks and the session's latency. Blocks
 * that arrive before the latency is known are held back to a second before the
 * run's start, so the bins are aligned on time 0 once the latency is set.
 */
export class EnvelopeBuilder {
  private readonly sampleRate: number
  private readonly startFrame: number
  private readonly stepFrames: number
  private base: number | undefined
  private buffered: Array<{ readonly samples: Float32Array; readonly start: number }> = []
  /** The frame at which the next sample to add starts. */
  private nextFrame = 0
  private bin = 0
  private binStart = 0
  private binEnd = 0
  /** Sum of squared samples in the current bin; missing frames count as silence. */
  private sum = 0

  constructor(sampleRate: number, startFrame: number) {
    this.sampleRate = sampleRate
    this.startFrame = startFrame
    this.stepFrames = sampleRate / ENVELOPE_HZ
  }

  /** Adds a mic block and returns the levels it completes (none before the latency is set). */
  push(samples: Float32Array, start: number): string {
    if (this.base === undefined) {
      this.buffer(samples, start)
      return ""
    }
    return this.add(samples, start)
  }

  /**
   * Starts the clock at the run's first beat as the mic heard it, `latencyMs`
   * after it was scheduled, and returns the levels the buffered blocks complete.
   */
  setLatency(latencyMs: number): string {
    if (this.base !== undefined) return ""
    const base = this.startFrame + (latencyMs / 1000) * this.sampleRate
    this.base = base
    this.bin = 0
    this.binStart = Math.round(base)
    this.binEnd = Math.round(base + this.stepFrames)
    this.nextFrame = this.binStart
    this.sum = 0
    let out = ""
    for (const { samples, start } of this.buffered) out += this.add(samples, start)
    this.buffered = []
    return out
  }

  private buffer(samples: Float32Array, start: number): void {
    // Keep only a second before the run's start: enough for the longest measured latency.
    if (start + samples.length <= this.startFrame - this.sampleRate) return
    this.buffered.push({ samples, start })
  }

  private add(samples: Float32Array, start: number): string {
    const end = start + samples.length
    if (end <= this.nextFrame) return ""
    let out = ""
    const from = Math.max(0, this.nextFrame - start)
    for (let i = from; i < samples.length; i++) {
      const frame = start + i
      // A skipped block or a gap advances through the silent bins it leaves.
      while (frame >= this.binEnd) {
        out += this.finish()
        this.bin++
        this.binStart = this.binEnd
        this.binEnd = Math.round(this.base! + (this.bin + 1) * this.stepFrames)
      }
      const sample = samples[i]!
      this.sum += sample * sample
    }
    this.nextFrame = end
    return out
  }

  private finish(): string {
    const frames = this.binEnd - this.binStart
    const rms = frames > 0 ? Math.sqrt(this.sum / frames) : 0
    this.sum = 0
    const db = rms > 0 ? 20 * Math.log10(rms) : Number.NEGATIVE_INFINITY
    const fraction = Math.min(1, Math.max(0, (db - ENVELOPE_FLOOR_DB) / -ENVELOPE_FLOOR_DB))
    return LEVELS[Math.round(fraction * MAX_LEVEL)]!
  }
}
