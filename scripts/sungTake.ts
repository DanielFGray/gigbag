import { random } from "../src/click/synth.ts"

/**
 * Synthetic sung takes with known note starts: a harmonic voice source shaped
 * by vowel formants. It stands in for a singer where only a repeatable take
 * with exact note starts will do; it is no substitute for a recorded one.
 *
 * A note starts where its consonant begins, or where the pitch starts to move
 * when two notes are slurred, or where the vowel starts to change.
 */

export interface SungTake {
  readonly name: string
  /** Note starts in seconds, in order. */
  readonly notes: ReadonlyArray<number>
  /** MIDI note numbers, one per note start. */
  readonly pitches: ReadonlyArray<number>
  readonly render: (sampleRate: number) => Float32Array
}

/** Frequency and bandwidth of each formant, and the level of the sound. */
interface Vowel {
  readonly formants: ReadonlyArray<readonly [hz: number, width: number]>
  readonly level: number
}

const AH: Vowel = {
  formants: [
    [700, 90],
    [1220, 110],
    [2600, 160],
  ],
  level: 1,
}
const OO: Vowel = {
  formants: [
    [300, 70],
    [870, 100],
    [2240, 160],
  ],
  level: 0.8,
}
const EE: Vowel = {
  formants: [
    [280, 70],
    [2290, 120],
    [3010, 180],
  ],
  level: 0.8,
}
const M: Vowel = {
  formants: [
    [250, 60],
    [1000, 300],
    [2200, 300],
  ],
  level: 0.3,
}
const L: Vowel = {
  formants: [
    [360, 80],
    [1300, 150],
    [2700, 200],
  ],
  level: 0.5,
}

interface Style {
  /** How one note joins the one before it. */
  readonly join: "breath" | "slur" | "vowels" | "m-l" | "t"
  /** Seconds the level takes to rise from silence. */
  readonly attack: number
  /** Vibrato depth either side of the pitch, in cents. */
  readonly vibrato: number
  /** Seconds from one note start to the next. */
  readonly beat: number
  /** How much a held note swells from its start to its end, as a factor. */
  readonly swell?: number
}

/** Steps, leaps and repeats in a comfortable range. */
const MELODY = [57, 59, 60, 62, 64, 64, 62, 60, 67, 65, 64, 62, 60, 60, 55, 57, 59, 62, 60, 59, 57, 64, 60, 57]
/** The melody without repeats: a slur cannot restate a pitch. */
const SLURRED = MELODY.filter((pitch, i) => pitch !== MELODY[i - 1])

const QUARTER = 60 / 90
const EIGHTH = QUARTER / 2
/** Silence before the first note, as a mic is open before the singer starts. */
const LEAD = 1
const GAP = 0.08
const RELEASE = 0.06
const GLIDE = 0.06
const CONSONANT = 0.08

const STYLES: ReadonlyArray<readonly [name: string, style: Style, pitches: ReadonlyArray<number>]> = [
  ["ah, detached", { join: "breath", attack: 0.04, vibrato: 30, beat: QUARTER }, MELODY],
  ["ah, soft attack", { join: "breath", attack: 0.15, vibrato: 30, beat: QUARTER }, MELODY],
  ["ta syllables", { join: "t", attack: 0.02, vibrato: 30, beat: QUARTER }, MELODY],
  ["ta syllables, 8ths", { join: "t", attack: 0.02, vibrato: 0, beat: EIGHTH }, MELODY],
  ["la/ma syllables", { join: "m-l", attack: 0.04, vibrato: 30, beat: QUARTER }, MELODY],
  ["vowel changes", { join: "vowels", attack: 0.04, vibrato: 30, beat: QUARTER }, MELODY],
  ["slurred", { join: "slur", attack: 0.04, vibrato: 0, beat: QUARTER }, SLURRED],
  ["slurred, vibrato", { join: "slur", attack: 0.04, vibrato: 60, beat: QUARTER }, SLURRED],
  ["slurred, 8ths", { join: "slur", attack: 0.04, vibrato: 0, beat: EIGHTH }, SLURRED],
  ["held, wide vibrato", { join: "breath", attack: 0.1, vibrato: 100, beat: 3, swell: 2 }, MELODY.slice(0, 6)],
]

export const SUNG_TAKES: ReadonlyArray<SungTake> = STYLES.map(([name, style, pitches]) => ({
  name,
  pitches,
  notes: pitches.map((_, i) => LEAD + i * style.beat),
  render: (sampleRate) => sing(sampleRate, style, pitches),
}))

/** The control values are computed every CONTROL seconds and interpolated between. */
const CONTROL = 0.005
const MAX_HARMONIC_HZ = 5000
const VIBRATO_HZ = 5.5
/** Vibrato sets in this long after a note starts. */
const VIBRATO_DELAY = 0.2

function sing(sampleRate: number, style: Style, pitches: ReadonlyArray<number>): Float32Array {
  const { beat } = style
  const seconds = LEAD + pitches.length * beat + 0.5
  const out = new Float32Array(Math.round(seconds * sampleRate))
  const block = Math.round(CONTROL * sampleRate)
  const harmonics = Math.floor(MAX_HARMONIC_HZ / hz(Math.min(...pitches)))
  const phases = new Float64Array(harmonics)
  let before = new Float64Array(harmonics)
  for (let start = 0; start < out.length; start += block) {
    const t = (start + block) / sampleRate - LEAD
    const i = Math.min(pitches.length - 1, Math.floor(t / beat))
    const amplitudes = new Float64Array(harmonics)
    let f0 = hz(pitches[0]!)
    if (i >= 0) {
      const into = t - i * beat
      const glide = style.join === "slur" && i > 0 ? Math.min(1, into / GLIDE) : 1
      const pitch = glide < 1 ? pitches[i - 1]! + (pitches[i]! - pitches[i - 1]!) * glide : pitches[i]!
      const depth = style.vibrato * Math.min(1, Math.max(0, (into - VIBRATO_DELAY) / 0.2))
      f0 = hz(pitch + (depth / 100) * Math.sin(2 * Math.PI * VIBRATO_HZ * t))
      const vowel = vowelAt(style, i, into)
      const level = 0.12 * vowel.level * envelope(style, i, pitches.length, into)
      for (let h = 0; h < harmonics && f0 * (h + 1) < MAX_HARMONIC_HZ; h++)
        amplitudes[h] = (level * resonance(vowel, f0 * (h + 1))) / (h + 1)
    }
    for (let h = 0; h < harmonics; h++) {
      const step = (2 * Math.PI * f0 * (h + 1)) / sampleRate
      for (let n = 0; n < block && start + n < out.length; n++) {
        phases[h]! += step
        out[start + n]! += (before[h]! + ((amplitudes[h]! - before[h]!) * n) / block) * Math.sin(phases[h]!)
      }
    }
    before = amplitudes
  }
  if (style.join === "t")
    pitches.forEach((_, i) => burst(out, sampleRate, Math.round((LEAD + i * beat) * sampleRate), i))
  return out
}

/** The level of note `i` of `count`, `into` seconds after its start. */
function envelope(style: Style, i: number, count: number, into: number): number {
  const separate = style.join === "breath" || style.join === "t"
  // A "t" stops the breath before it; a slur, a vowel change and a hum do not.
  const sounding = style.beat - (style.join === "breath" ? GAP : style.join === "t" ? GAP / 2 : 0)
  const onset = style.join === "t" ? into - 0.03 : into
  const attack = separate || i === 0 ? Math.min(1, Math.max(0, onset / style.attack)) : 1
  const release = separate || i === count - 1 ? Math.min(1, Math.max(0, (sounding - into) / RELEASE)) : 1
  const swell = 1 + ((style.swell ?? 1) - 1) * Math.min(1, into / style.beat)
  return (attack * release * swell) / (style.swell ?? 1)
}

function vowelAt(style: Style, i: number, into: number): Vowel {
  if (style.join === "vowels") {
    const cycle = [AH, OO, EE]
    return blend(cycle[(i + 2) % 3]!, cycle[i % 3]!, into / GLIDE)
  }
  if (style.join === "m-l") return blend(i % 2 === 0 ? M : L, AH, (into - CONSONANT) / 0.04)
  return AH
}

/** `from` turning into `to` as `amount` goes from 0 to 1. */
function blend(from: Vowel, to: Vowel, amount: number): Vowel {
  const x = Math.min(1, Math.max(0, amount))
  const lerp = (a: number, b: number) => a + (b - a) * x
  return {
    formants: from.formants.map(([f, w], i) => [lerp(f, to.formants[i]![0]), lerp(w, to.formants[i]![1])] as const),
    level: lerp(from.level, to.level),
  }
}

/** The formants' gain at `f`: a sum of resonance peaks, each weaker than the one below. */
const resonance = (vowel: Vowel, f: number): number =>
  vowel.formants.reduce((sum, [centre, width], i) => sum + 0.6 ** i / Math.hypot(1, (f - centre) / width), 0)

/** The noise of a "t": 25 ms of differenced (high-passed) noise, dying away. */
function burst(out: Float32Array, sampleRate: number, at: number, seed: number): void {
  const next = random(seed)
  let last = 0
  for (let n = 0; n < 0.025 * sampleRate && at + n < out.length; n++) {
    const x = next() * 2 - 1
    out[at + n]! += 0.06 * (x - last) * Math.exp(-n / (0.008 * sampleRate))
    last = x
  }
}

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12)
