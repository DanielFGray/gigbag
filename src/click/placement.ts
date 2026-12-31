import { PowerSpectrum } from "./fft.ts"
import { predictionError, predictor } from "./lpc.ts"

/**
 * Where a detected note starts, and the measures that placed it.
 *
 * All positions are context frames. The short windows start at `trainStart`,
 * one every `hop` frames; window w covers [trainStart + w·hop, + size).
 */
export interface Placement {
  /** The note start, or undefined when nothing in the search span rises above the sound before it. */
  readonly frame: number | undefined
  /** The training sound is [trainStart, searchStart); the note starts in [searchStart, searchEnd). */
  readonly trainStart: number
  readonly searchStart: number
  readonly searchEnd: number
  readonly size: number
  readonly hop: number
  /** Windows that lie wholly in the training sound. */
  readonly trainedWindows: number
  /**
   * How far the prediction error rises in each short window over what came just
   * before it, in dB: the weighted mean over the instrument bins (NotePlacer)
   * of what each rises over its loudest, or 0 where it does not. 0 in the
   * training windows.
   */
  readonly error: Float64Array
  /** The same rise of the samples themselves. */
  readonly sound: Float64Array
}

/**
 * Places a note in a span of mic samples where a detector found it, from the
 * sound just before the span (the training sound).
 *
 * Two signals rise when a note starts. The samples themselves rise when the
 * note adds power, or strikes again after the old one has started to die away.
 * The prediction error of a linear predictor fitted to the training sound
 * (lpc.ts) rises when the note brings a spectrum the training sound did not
 * have, such as a legato bass note at the old note's level. This follows
 * Glover, Lazzarini & Timoney (EURASIP 2011), who detect onsets by
 * linear-prediction error.
 *
 * Each short window is compared, bin by bin, with the loudest of the windows
 * that ended in the REFERENCE_SECONDS before it began. That is long enough to
 * hold a period of a low note, whose ripple is then no rise, and short enough
 * to still see the dip before a note struck again. The dB rises are averaged
 * over the bins with the low ones weighted up, by one over the square root of
 * the frequency. Weighted alike, the many high bins, which mostly hold noise,
 * drown a note's partials; weighted by octave, the few low bins, where the
 * click leaks past its own, outweigh a quiet note. Each window takes the
 * larger rise of the two signals.
 *
 * The note's rise is the first window to reach half the largest, which finds
 * the first note of a strum, not the loudest. From there it is followed back
 * while it stays above FOOT of the largest rise, and at least MIN_RISE_DB: the
 * click leaks past its own bins, and a note sounding on it must not be timed by
 * that. The note starts where the last window that had not risen gives way to
 * the next. A step and a slow swell are both timed by their first departure
 * from the sound before, so the ripple of a swelling low note does not move it.
 */
export class NotePlacer {
  readonly size: number
  readonly hop: number
  /** Frames of training sound. */
  readonly trainFrames: number
  private readonly spectrum: PowerSpectrum
  /** Each bin's share of the mean rise: one over the square root of its frequency, and 0 for the click's bins. */
  private readonly weights: Float64Array
  /** The reference windows of window w are those from w - reach to w - size / hop. */
  private readonly reach: number
  /** Bin power that counts as silence: SILENCE_DB under a full-scale sine, which reads (size / 4)² in its bin. */
  private readonly silence: number

  /** `isClickBin` marks the click's bins in a spectrum of `size`, which the measures leave out. */
  constructor(sampleRate: number, size: number, hop: number, isClickBin: Uint8Array) {
    this.size = size
    this.hop = hop
    this.trainFrames = Math.round(TRAIN_SECONDS * sampleRate)
    this.spectrum = new PowerSpectrum(size)
    const weights = Float64Array.from({ length: this.spectrum.bins }, (_, b) =>
      isClickBin[b] === 1 ? 0 : 1 / Math.sqrt(b + 1),
    )
    const total = weights.reduce((sum, weight) => sum + weight, 0)
    this.weights = weights.map((weight) => weight / total)
    this.reach = Math.round((REFERENCE_SECONDS * sampleRate) / hop)
    this.silence = (size / 4) ** 2 * 10 ** (SILENCE_DB / 10)
  }

  /** Frames before `searchStart` that `place` reads. */
  get history(): number {
    return this.trainFrames + PREDICTOR_ORDER
  }

  /** Places the note that started in [searchStart, searchEnd). `read` must hold the frames from `searchStart - history`. */
  place(read: (frame: number) => number, searchStart: number, searchEnd: number): Placement {
    const { size, hop } = this
    const trainStart = searchStart - this.trainFrames
    const weights = predictor(
      Float64Array.from({ length: this.trainFrames }, (_, i) => read(trainStart + i)),
      PREDICTOR_ORDER,
    )
    const errors = Float64Array.from({ length: searchEnd - trainStart }, (_, i) =>
      predictionError(weights, read, trainStart + i),
    )
    const windows = Math.floor((errors.length - size) / hop) + 1
    const trainedWindows = Math.floor((this.trainFrames - size) / hop) + 1
    const error = this.rise(windows, trainedWindows, (w, i) => errors[w * hop + i]!)
    const sound = this.rise(windows, trainedWindows, (w, i) => read(trainStart + w * hop + i))
    const quiet = lastBeforeRise(error, sound, trainedWindows)
    return {
      // Halfway between the ends of the last quiet window and the next, less the hop
      // at a window's end that its taper all but silences.
      frame: quiet === undefined ? undefined : trainStart + quiet * hop + size - hop / 2,
      trainStart,
      searchStart,
      searchEnd,
      size,
      hop,
      trainedWindows,
      error,
      sound,
    }
  }

  /** The rise of each window from `trained` on over its reference windows, as NotePlacer describes. */
  private rise(windows: number, trained: number, sample: (w: number, i: number) => number): Float64Array {
    const spectra = Array.from({ length: windows }, (_, w) => {
      const power = new Float64Array(this.spectrum.bins)
      this.spectrum.compute((i) => sample(w, i), power)
      return power
    })
    const apart = this.size / this.hop
    const loudest = new Float64Array(this.spectrum.bins)
    const db = new Float64Array(windows)
    for (let w = trained; w < windows; w++) {
      loudest.fill(this.silence)
      for (let v = w - this.reach; v <= w - apart; v++)
        spectra[v]!.forEach((p, b) => (loudest[b] = Math.max(loudest[b]!, p)))
      spectra[w]!.forEach((p, b) => {
        if (p > loudest[b]!) db[w]! += this.weights[b]! * 10 * Math.log10(p / loudest[b]!)
      })
    }
    return db
  }
}

/** The last window before the note's rise, as NotePlacer describes; undefined when nothing rises. */
const lastBeforeRise = (error: Float64Array, sound: Float64Array, trained: number): number | undefined => {
  const db = error.map((errorDb, w) => Math.max(errorDb, sound[w]!))
  const top = Math.max(...db.subarray(trained))
  if (!(top > 0)) return undefined
  let first = trained
  while (db[first]! < top / 2) first++
  // A faint note's rise never reaches MIN_RISE_DB, and is followed back to half its largest.
  const floor = Math.min(Math.max(MIN_RISE_DB, FOOT * top), top / 2)
  while (db[first - 1]! >= floor) first--
  return first - 1
}

/** Training sound before a note, for the predictor and the first windows' references. */
const TRAIN_SECONDS = 0.04
/** Enough weights to model a dozen ringing partials. */
const PREDICTOR_ORDER = 24
/** How long before a window its reference windows start: just over a period of a low E on bass (24 ms). */
const REFERENCE_SECONDS = 0.025
/** A window that rises less than this has not heard the note: noise stays under it. */
const MIN_RISE_DB = 1
/** The click's leak past its bins rises less than this share of what a drum hit on top of it does. */
const FOOT = 0.15
/** A reference quieter than this counts as this, so a note after digital silence still rises above it. */
const SILENCE_DB = -120
