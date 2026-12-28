import { CLICK_ONSET_SECONDS, clickWaveform } from "./click.ts"
import { Listener } from "./listener.ts"

/**
 * Turns frames into timing. The mic hears the click and the player on one
 * clock, so a note's error is its arrival minus the click's arrival. Output
 * and input latency appear in both and cancel out.
 */

/** Notes per beat that the player aims at: 1 for quarter notes at a 4/4 beat, 2 for eighths, and so on. */
export type Subdivision = 1 | 2 | 3 | 4

/** A time signature, as a master bar of the score gives it (`timeSignatureNumerator` over `timeSignatureDenominator`). */
export interface TimeSignature {
  readonly numerator: number
  readonly denominator: number
  /** The beat groups the score writes for the bar (its beaming), as lengths in 16th notes that fill it. */
  readonly grouping?: ReadonlyArray<number>
}

/**
 * The click options a time signature implies. A simple meter clicks each written beat: the numerator, with
 * `subdivision` 1. A compound meter (an eighth or shorter denominator, and a numerator of 6, 9, 12, 18 and so on)
 * clicks its dotted beats, a third of the numerator, with `subdivision` 3 to score the eighths inside each. 3/8 has
 * one dotted beat per bar, which is too few to click, so it counts as simple. 15/8 and 15/16 count as odd meters,
 * not compound: every written beat clicks (`beatGroups` gives their accents).
 */
export const clickOptionsOfTimeSignature = ({
  numerator,
  denominator,
}: TimeSignature): { readonly beatsPerBar: number; readonly subdivision: Subdivision } =>
  denominator >= 8 && numerator > 3 && numerator % 3 === 0 && (numerator % 2 === 0 || numerator === 9)
    ? { beatsPerBar: numerator / 3, subdivision: 3 }
    : { beatsPerBar: numerator, subdivision: 1 }

/**
 * The groups a bar of the meter falls into, as lengths in 16th notes: the score's `grouping` when it has one,
 * otherwise the dotted beats of a compound meter, 2s ending in a 3 for an odd meter of 5 beats or more, and the
 * whole bar for the rest. The click accents where they start, and a take's note values show them.
 */
export const beatGroups = (meter: TimeSignature): ReadonlyArray<number> => {
  if (meter.grouping !== undefined) return meter.grouping
  const { numerator, denominator } = meter
  const beat = 16 / denominator
  const { beatsPerBar, subdivision } = clickOptionsOfTimeSignature(meter)
  if (subdivision === 3) return Array<number>(beatsPerBar).fill(3 * beat)
  if (numerator < 5 || numerator % 2 === 0) return [numerator * beat]
  return [...Array<number>((numerator - 3) / 2).fill(2 * beat), 3 * beat]
}

export interface Hit {
  /** Signed error in milliseconds: negative is early, positive is late. */
  readonly offsetMs: number
  /** Beats since the first beat after the count-in. */
  readonly beat: number
  /** Which note within the beat the hit aimed at, from 0. */
  readonly step: number
  /**
   * Milliseconds from this grid point to the next written note: the
   * subdivision step, for the last note too, since the grid continues past
   * the take's end.
   */
  readonly gapMs: number
}

/**
 * Places a note on the nearest grid point. `atMs` is the note's time after
 * the first beat after the count-in, as the mic heard that beat.
 */
export const placeHit = (atMs: number, beatMs: number, subdivision: Subdivision): Hit => {
  const stepMs = beatMs / subdivision
  const steps = Math.round(atMs / stepMs)
  return {
    offsetMs: atMs - steps * stepMs,
    // Adding 0 turns the -0 that Math.round gives just before beat 0 into 0.
    beat: Math.floor(steps / subdivision) + 0,
    step: ((steps % subdivision) + subdivision) % subdivision,
    gapMs: stepMs,
  }
}

/**
 * The listener's delay on the clean click: the frame it reports minus the
 * frame where the click sounds (CLICK_ONSET_SECONDS into the waveform).
 * Subtracting it from each measured arrival gives the time the click sounded
 * at the mic.
 */
const clickBiasCache = new Map<number, number>()

export const clickBias = (sampleRate: number): number => {
  const cached = clickBiasCache.get(sampleRate)
  if (cached !== undefined) return cached
  const listener = new Listener(sampleRate)
  const start = Math.round(sampleRate * 0.2)
  const signal = new Float32Array(Math.round(sampleRate * 0.6))
  signal.set(clickWaveform(sampleRate), start)
  listener.push(signal, 0)
  const arrival = listener.clickArrival(0, signal.length)
  if (arrival === undefined) throw new Error("the listener does not hear the clean click")
  const bias = arrival - start - CLICK_ONSET_SECONDS * sampleRate
  clickBiasCache.set(sampleRate, bias)
  return bias
}

export const median = (values: ReadonlyArray<number>): number => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

export interface Summary {
  readonly count: number
  /** Mean error: negative means the player rushes, positive means the player drags. */
  readonly meanMs: number
  /** Standard deviation of the error: how consistent the player is. */
  readonly spreadMs: number
  /** Share of hits within their tight window, from 0 to 1. */
  readonly tight: number
  /** Share of hits within their ok window, from 0 to 1. */
  readonly ok: number
}

/** The windows, in ms, that grade one note: tight, and ok (a slip still counted). */
export interface Tolerance {
  readonly tightMs: number
  readonly okMs: number
}

/** The band a take is graded with: the windows as a function of the gap to the next written note. */
export type Band = (gapMs: number) => Tolerance

/**
 * The kit's tolerance curve, scaled by `strictness`: how far early or late a
 * note may land and still be tight, and how far to still be ok, against the
 * gap to the next written note. It is stricter when there is time to be
 * precise, and a gap outside `ANCHORS` takes the nearest anchor's windows. A
 * strictness of 1 is the curve itself, 2 halves both windows, 0.5 doubles
 * them; it must be positive.
 */
export const tolerance = (gapMs: number, strictness = 1): Tolerance => {
  const gap = Math.min(Math.max(gapMs, ANCHORS[0]![0]!), ANCHORS.at(-1)![0]!)
  const i = ANCHORS.findLastIndex(([at]) => at <= gap)
  const [from, tightFrom, okFrom] = ANCHORS[i]!
  const next = Math.min(i + 1, ANCHORS.length - 1)
  const [to, tightTo, okTo] = ANCHORS[next]!
  const t = next === i ? 0 : (gap - from) / (to - from)
  return {
    tightMs: (tightFrom + t * (tightTo - tightFrom)) / strictness,
    okMs: (okFrom + t * (okTo - okFrom)) / strictness,
  }
}

/**
 * The curve's provisional anchors, `[gapMs, tightMs, okMs]`, gap ascending.
 * Between them the curve is straight; the tuning task sets them from the
 * real-take set.
 */
const ANCHORS: ReadonlyArray<readonly [gapMs: number, tightMs: number, okMs: number]> = [
  [75, 15, 38],
  [125, 13, 33],
  [250, 11, 27],
  [500, 8, 20],
]

export const summarize = (hits: ReadonlyArray<Pick<Hit, "offsetMs" | "gapMs">>, band: Band = tolerance): Summary => {
  const count = hits.length
  if (count === 0) return { count, meanMs: 0, spreadMs: 0, tight: 0, ok: 0 }
  const meanMs = hits.reduce((sum, hit) => sum + hit.offsetMs, 0) / count
  const variance = hits.reduce((sum, hit) => sum + (hit.offsetMs - meanMs) ** 2, 0) / count
  let tight = 0
  let ok = 0
  for (const hit of hits) {
    const error = Math.abs(hit.offsetMs)
    const windows = band(hit.gapMs)
    if (error <= windows.tightMs) tight++
    if (error <= windows.okMs) ok++
  }
  return { count, meanMs, spreadMs: Math.sqrt(variance), tight: tight / count, ok: ok / count }
}
