/**
 * Live single-note pitch tracking for the capture worklet's mic blocks.
 *
 * The saved take is graded from basic-pitch; this tracker exists only for
 * feedback while the player plays: the pitch trace and the tuner. It never
 * feeds the timing session or the grade.
 *
 * The tracker is YIN (de Cheveigné & Kawahara, JASA 2002): the squared
 * difference of the newest window against itself at each lag, normalised by
 * its running mean (the cumulative mean normalised difference function), and
 * the first lag under the threshold, refined by parabolic interpolation.
 * The signal is boxcar-averaged down to about 24 kHz first, which cuts the
 * work while keeping guitar pitch well below Nyquist. A reading is computed at
 * most every 10 ms once the 37 ms history buffer has filled, so a new note is
 * answered within about 50 ms.
 */

/** What the tracker heard at one moment. */
export interface Pitch {
  /** Fundamental frequency in Hz. */
  readonly hz: number
  /** Fractional MIDI note number: A4 is 69, 440 Hz. */
  readonly midi: number
  /** YIN's clarity, 0 to 1: 1 is a perfectly periodic waveform. */
  readonly clarity: number
}

/** A pitch timed on the AudioContext frame clock. */
export interface PitchReading extends Pitch {
  /** Context frame just past the newest sample the reading used. */
  readonly frame: number
}

/** A pitch on a take's clock, for a trace or a tuner. */
export interface PitchPoint extends Pitch {
  /** Milliseconds after the run's first beat, like `Note.atMs`; includes speaker-to-mic latency. */
  readonly atMs: number
}

/** Fractional MIDI note number of `hz`, with A4 (69) at 440 Hz. */
const midiOfHz = (hz: number): number => 69 + 12 * Math.log2(hz / 440)

/** Just under C2: below the lowest note of standard guitar tuning with margin, and above 60 Hz mains hum. */
const MIN_HZ = 65
/** Guitar's high E6 is 1318.5 Hz; the click's 2 kHz tone stays above this and is ignored. */
const MAX_HZ = 1500
/** Boxcar-averaged analysis rate. */
const ANALYSIS_RATE_HZ = 24_000
/** The integration window, about one and three-quarter periods of a low E. */
const WINDOW_SECONDS = 0.0213
/** The most often a reading is computed. */
const HOP_SECONDS = 0.01
/** YIN's threshold on the normalised difference; 0.2 accepts a plucked attack and rejects noise. */
const THRESHOLD = 0.2

export class PitchTracker {
  readonly sampleRate: number
  private readonly analysisRate: number
  private readonly decimation: number
  private readonly windowSize: number
  private readonly maxLag: number
  private readonly minLag: number
  private readonly hop: number
  private readonly bufferSize: number
  private readonly ring: Float32Array
  /** Chronological copy of the ring for analysis, oldest first. */
  private readonly window: Float64Array
  /** One lag longer than `maxLag`, to tell a dip at `maxLag` from a slope that falls on past it. */
  private readonly difference: Float64Array
  private readonly normalised: Float64Array
  private position = 0
  private filled = 0
  private decimationCount = 0
  private decimationSum = 0
  private untilAnalysis: number
  private nextFrame = Number.NaN

  constructor(sampleRate: number) {
    if (!Number.isFinite(sampleRate) || sampleRate <= 0) throw new RangeError(`sample rate ${sampleRate} is invalid`)
    this.sampleRate = sampleRate
    this.decimation = Math.max(1, Math.round(sampleRate / ANALYSIS_RATE_HZ))
    this.analysisRate = sampleRate / this.decimation
    this.windowSize = Math.max(2, Math.round(this.analysisRate * WINDOW_SECONDS))
    this.maxLag = Math.max(2, Math.round(this.analysisRate / MIN_HZ))
    this.minLag = Math.max(1, Math.floor(this.analysisRate / MAX_HZ))
    this.hop = Math.max(1, Math.round(this.analysisRate * HOP_SECONDS))
    this.bufferSize = this.windowSize + this.maxLag + 1
    this.ring = new Float32Array(this.bufferSize)
    this.window = new Float64Array(this.bufferSize)
    this.difference = new Float64Array(this.maxLag + 2)
    this.normalised = new Float64Array(this.maxLag + 2)
    this.untilAnalysis = this.hop
  }

  /**
   * Adds the next block of mic samples, starting at context frame `start`,
   * and returns the pitch readings completed in the block. A gap in the stream
   * starts the analysis afresh rather than joining the two sides of the gap.
   */
  push(samples: Float32Array, start: number): Array<PitchReading> {
    if (Number.isNaN(this.nextFrame)) this.nextFrame = start
    else if (start !== this.nextFrame) this.reset()
    this.nextFrame = start + samples.length
    const readings: Array<PitchReading> = []
    for (let i = 0; i < samples.length; i++) {
      this.decimationSum += samples[i]!
      this.decimationCount++
      if (this.decimationCount < this.decimation) continue
      const sample = this.decimationSum / this.decimation
      this.decimationSum = 0
      this.decimationCount = 0
      this.ring[this.position] = sample
      this.position = (this.position + 1) % this.bufferSize
      if (this.filled < this.bufferSize) this.filled++
      this.untilAnalysis--
      if (this.filled < this.bufferSize || this.untilAnalysis > 0) continue
      this.untilAnalysis = this.hop
      const reading = this.analyse(start + i + 1)
      if (reading !== undefined) readings.push(reading)
    }
    return readings
  }

  private analyse(frame: number): PitchReading | undefined {
    const { ring, position, bufferSize, window, windowSize, maxLag, difference, normalised } = this
    for (let i = 0; i < bufferSize; i++) window[i] = ring[(position + i) % bufferSize]!
    const first = maxLag + 1
    const end = first + windowSize
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      let sum = 0
      for (let i = first; i < end; i++) {
        const delta = window[i]! - window[i - lag]!
        sum += delta * delta
      }
      difference[lag] = sum
    }
    normalised[0] = 1
    let cumulative = 0
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      cumulative += difference[lag]!
      normalised[lag] = cumulative > 0 ? (difference[lag]! * lag) / cumulative : 1
    }
    for (let lag = 1; lag <= maxLag; lag++) {
      if (normalised[lag]! >= THRESHOLD) continue
      while (lag <= maxLag && normalised[lag + 1]! < normalised[lag]!) lag++
      // A dip before minLag is a pitch above MAX_HZ (such as the click's
      // 2 kHz tone). Reject the note rather than taking its octave below.
      if (lag < this.minLag) return undefined
      // Still falling at the longest lag: a pitch below MIN_HZ, such as mains hum.
      if (lag > maxLag) return undefined
      const before = difference[lag - 1]!
      const at = difference[lag]!
      const after = difference[lag + 1]!
      const curvature = before - 2 * at + after
      let shift = curvature !== 0 ? (0.5 * (before - after)) / curvature : 0
      if (!(shift >= -1 && shift <= 1)) shift = 0
      const hz = this.analysisRate / (lag + shift)
      return {
        frame,
        hz,
        midi: midiOfHz(hz),
        clarity: Math.max(0, Math.min(1, 1 - normalised[lag]!)),
      }
    }
    return undefined
  }

  private reset(): void {
    this.ring.fill(0)
    this.position = 0
    this.filled = 0
    this.decimationCount = 0
    this.decimationSum = 0
    this.untilAnalysis = this.hop
  }
}
