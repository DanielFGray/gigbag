/**
 * Drum exercises written in music terms, and alphaTex to read them in alphaTab:
 * a stroke (sticking hand, accent, grace, diddle) on a subdivision fills the
 * bars of an exercise; pure transforms rotate, invert and displace accents;
 * limb mapping plays the sticking between a pair of limbs on kit voices.
 */
import { Schema } from "effect"

export const Hand = Schema.Literals(["R", "L"])
export type Hand = typeof Hand.Type

const otherHand = (hand: Hand): Hand => (hand === "R" ? "L" : "R")

export const Limb = Schema.Literals(["RH", "LH", "RF", "LF"])
export type Limb = typeof Limb.Type

/** The six pairs of limbs a sticking can be played between. The first limb plays R, the second L. */
export const LIMB_PAIRS = ["RH+LH", "RF+LF", "RH+RF", "LH+LF", "RH+LF", "LH+RF"] as const
export const LimbPair = Schema.Literals(LIMB_PAIRS)
export type LimbPair = typeof LimbPair.Type

const PAIR_LIMBS: Record<LimbPair, { readonly R: Limb; readonly L: Limb }> = {
  "RH+LH": { R: "RH", L: "LH" },
  "RF+LF": { R: "RF", L: "LF" },
  "RH+RF": { R: "RH", L: "RF" },
  "LH+LF": { R: "LH", L: "LF" },
  "RH+LF": { R: "RH", L: "LF" },
  "LH+RF": { R: "LH", L: "RF" },
}

/** The kit pieces a stroke can play, named as alphaTab's default percussion map reads them. */
export const VOICES = [
  "snare",
  "kick",
  "closedHiHat",
  "openHiHat",
  "pedalHiHat",
  "ride",
  "crash",
  "highTom",
  "midTom",
  "lowTom",
] as const
export const Voice = Schema.Literals(VOICES)
export type Voice = typeof Voice.Type

/** The alphaTex articulation for each kit voice, in alphaTab's default percussion kit. */
const VOICE_ARTICULATION: Record<Voice, string> = {
  snare: "SnareHit",
  kick: "KickHit",
  closedHiHat: "HiHatClosed",
  openHiHat: "HiHatOpen",
  pedalHiHat: "PedalHiHatHit",
  ride: "RideMiddle",
  crash: "CrashHighHit",
  highTom: "HighTomHit",
  midTom: "MidTomHit",
  lowTom: "LowTomHit",
}

/** The kit voice each limb plays: hands on the snare, right foot on the kick and left foot on the pedal hat. */
export const LimbVoices = Schema.Struct({
  RH: Voice,
  LH: Voice,
  RF: Voice,
  LF: Voice,
})
export type LimbVoices = typeof LimbVoices.Type

export const DEFAULT_LIMB_VOICES: LimbVoices = {
  RH: "snare",
  LH: "snare",
  RF: "kick",
  LF: "pedalHiHat",
}

export const Grace = Schema.Literals(["none", "flam", "drag"])
export type Grace = typeof Grace.Type

/** Grace strokes written before a main stroke: a flam has one, a drag two. */
const GRACE_STROKES: Record<Grace, number> = { none: 0, flam: 1, drag: 2 }

/**
 * One slot of a pattern. `hand` is the sticking letter of the main stroke,
 * `accent` plays it loud, `grace` puts one or two grace strokes of the opposite
 * hand before it, and `diddle` plays the slot as two strokes of `hand` (the
 * accent on the first). The limb and kit voice come from the exercise mapping.
 */
export const Stroke = Schema.Struct({
  hand: Hand,
  accent: Schema.Boolean,
  grace: Grace,
  diddle: Schema.Boolean,
})
export type Stroke = typeof Stroke.Type

export type StrokeOptions = {
  readonly accent?: boolean
  readonly grace?: Grace
  readonly diddle?: boolean
}

/** A plain stroke, or one with an accent, grace or diddle. */
export function stroke(hand: Hand, { accent = false, grace = "none", diddle = false }: StrokeOptions = {}): Stroke {
  return { hand, accent, grace, diddle }
}

/**
 * The strokes a sticking string spells: `R` and `L` are plain strokes, `-` is a
 * rest, and whitespace is ignored.
 */
export function sticking(text: string): ReadonlyArray<Stroke | null> {
  const slots: Array<Stroke | null> = []
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (char === "R" || char === "L") slots.push(stroke(char))
    else if (char === "-") slots.push(null)
    else if (!/\s/.test(char))
      throw new Error(
        `Unexpected sticking character '${char}' at position ${index + 1}; expected R, L, - or whitespace.`,
      )
  }
  return slots
}

export const SUBDIVISIONS = [
  "quarters",
  "eighths",
  "sixteenths",
  "thirty-seconds",
  "eighth-triplets",
  "sixteenth-triplets",
] as const
export const Subdivision = Schema.Literals(SUBDIVISIONS)
export type Subdivision = typeof Subdivision.Type

type SubdivisionInfo = {
  readonly perQuarter: number
  /** alphaTex's note value: 4 is a quarter, 16 a sixteenth. */
  readonly duration: number
  /** alphaTex's `{tu n}` numerator when the subdivision is a tuplet; the default denominator fits it. */
  readonly tuplet?: number
}

const SUBDIVISION_INFO: Record<Subdivision, SubdivisionInfo> = {
  quarters: { perQuarter: 1, duration: 4 },
  eighths: { perQuarter: 2, duration: 8 },
  sixteenths: { perQuarter: 4, duration: 16 },
  "thirty-seconds": { perQuarter: 8, duration: 32 },
  "eighth-triplets": { perQuarter: 3, duration: 8, tuplet: 3 },
  "sixteenth-triplets": { perQuarter: 6, duration: 16, tuplet: 3 },
}

/**
 * Strokes on a subdivision. Each entry is one slot, a stroke or null for a
 * rest. A pattern in an exercise fills one bar of its meter.
 */
export const Pattern = Schema.Struct({
  subdivision: Subdivision,
  strokes: Schema.Array(Schema.NullOr(Stroke)),
})
export type Pattern = typeof Pattern.Type

/** A pattern of strokes on a subdivision. */
export function pattern(subdivision: Subdivision, strokes: ReadonlyArray<Stroke | null>): Pattern {
  return { subdivision, strokes }
}

/** The pattern's slots repeated end to end, `times` times. */
export function repeat(source: Pattern, times: number): Pattern {
  if (!Number.isInteger(times) || times < 1)
    throw new Error(`A pattern repeats a whole number of times, at least once; got ${times}.`)
  return {
    subdivision: source.subdivision,
    strokes: Array.from({ length: times }).flatMap(() => source.strokes),
  }
}

function shiftOf(length: number, by: number, what: string): number {
  if (!Number.isInteger(by)) throw new Error(`A shift is a whole number of ${what}; got ${by}.`)
  return ((by % length) + length) % length
}

/**
 * Left-rotates the pattern's slots by `by`: the first `by` slots move to the
 * end, as Fig. 1 becomes Fig. 2 in the rudimental permutations. Negative `by`
 * rotates the other way.
 */
export function rotate(source: Pattern, by: number): Pattern {
  const length = source.strokes.length
  if (length === 0) return source
  const shift = shiftOf(length, by, "strokes")
  return {
    subdivision: source.subdivision,
    strokes: [...source.strokes.slice(shift), ...source.strokes.slice(0, shift)],
  }
}

/** Swaps R and L on every stroke; rests stay rests and each stroke keeps its ornaments. */
export function invert(source: Pattern): Pattern {
  return {
    subdivision: source.subdivision,
    strokes: source.strokes.map((slot) => (slot === null ? null : { ...slot, hand: otherHand(slot.hand) })),
  }
}

/**
 * Moves every accent forward `by` strokes among the pattern's strokes, wrapping
 * past the end. Rests are skipped and stay unaccented; positive `by` is later.
 */
export function displaceAccent(source: Pattern, by: number): Pattern {
  const strokes = source.strokes.flatMap((slot, at) => (slot === null ? [] : [{ at, slot }]))
  if (strokes.length === 0) return source
  const shift = shiftOf(strokes.length, by, "strokes")
  const accented = new Set(
    strokes.flatMap(({ slot }, index) => (slot.accent ? [(index + shift) % strokes.length] : [])),
  )
  const accentAt = new Map(strokes.map(({ at }, index) => [at, accented.has(index)]))
  return {
    subdivision: source.subdivision,
    strokes: source.strokes.map((slot, at) => (slot === null ? null : { ...slot, accent: accentAt.get(at) === true })),
  }
}

export const Meter = Schema.Struct({
  numerator: Schema.Int.check(Schema.isGreaterThan(0)),
  denominator: Schema.Int.check(Schema.isGreaterThan(0)),
})
export type Meter = typeof Meter.Type

const COMMON_TIME: Meter = { numerator: 4, denominator: 4 }

/**
 * A drum exercise: a title and tempo, one meter, the pattern of each bar, and
 * how the R and L strokes are played on limbs and kit voices.
 */
export const Exercise = Schema.Struct({
  title: Schema.String,
  tempo: Schema.Finite.check(Schema.isGreaterThan(0)),
  meter: Meter,
  bars: Schema.Array(Pattern),
  limbs: LimbPair,
  voices: LimbVoices,
})
export type Exercise = typeof Exercise.Type

export type ExerciseOptions = {
  readonly title: string
  /** Quarter notes a minute. */
  readonly tempo: number
  /** Defaults to 4/4. */
  readonly meter?: Meter
  readonly bars: ReadonlyArray<Pattern>
  /** Defaults to hands: RH+LH. */
  readonly limbs?: LimbPair
  /** Kit voices by limb; unlisted limbs keep their defaults. */
  readonly voices?: Partial<LimbVoices>
}

/** An exercise with defaults filled in: 4/4, the hands, and the default kit for each limb. */
export function exercise({
  title,
  tempo,
  meter = COMMON_TIME,
  bars,
  limbs = "RH+LH",
  voices,
}: ExerciseOptions): Exercise {
  return {
    title,
    tempo,
    meter,
    bars,
    limbs,
    voices: { ...DEFAULT_LIMB_VOICES, ...voices },
  }
}

/**
 * Plays the exercise's R and L strokes with another limb pair and, when given,
 * other kit voices (unlisted limbs keep the exercise's voices). Returns a new
 * exercise.
 */
export function mapLimbs(source: Exercise, limbs: LimbPair, voices?: Partial<LimbVoices>): Exercise {
  return voices === undefined ? { ...source, limbs } : { ...source, limbs, voices: { ...source.voices, ...voices } }
}

/** A number of slots one bar of this meter and subdivision needs. */
function barSlots(meter: Meter, subdivision: Subdivision): number {
  const { perQuarter } = SUBDIVISION_INFO[subdivision]
  const slots = (meter.numerator * 4 * perQuarter) / meter.denominator
  if (!Number.isInteger(slots) || slots < 1)
    throw new Error(`${meter.numerator}/${meter.denominator} cannot be filled evenly with ${subdivision}.`)
  return slots
}

type WrittenBeat = {
  readonly token: string
  /** The sticking letter, or null for a rest. */
  readonly lyric: string | null
}

function voiceOf(source: Exercise, hand: Hand): { readonly voice: Voice; readonly articulation: string } {
  const voice = source.voices[PAIR_LIMBS[source.limbs][hand]]
  return { voice, articulation: VOICE_ARTICULATION[voice] }
}

function restBeat(subdivision: Subdivision): WrittenBeat {
  const { duration, tuplet } = SUBDIVISION_INFO[subdivision]
  return { token: `r.${duration}${tuplet === undefined ? "" : `{tu ${tuplet}}`}`, lyric: null }
}

function graceBeats(source: Exercise, slot: Stroke): ReadonlyArray<WrittenBeat> {
  const count = GRACE_STROKES[slot.grace]
  if (count === 0) return []
  const hand = otherHand(slot.hand)
  const { articulation } = voiceOf(source, hand)
  const token = `${articulation}.8{gr}`
  return Array.from({ length: count }, () => ({ token, lyric: hand }))
}

function mainBeats(source: Exercise, slot: Stroke, subdivision: Subdivision): ReadonlyArray<WrittenBeat> {
  const { duration, tuplet } = SUBDIVISION_INFO[subdivision]
  const { articulation } = voiceOf(source, slot.hand)
  // A diddle halves the slot into two strokes: every plain value doubles and
  // every tuplet count doubles with it, using alphaTex's default denominators.
  const hits = slot.diddle ? 2 : 1
  const hitDuration = duration * hits
  const hitTuplet = tuplet === undefined ? undefined : tuplet * hits
  const tupletProp = hitTuplet === undefined ? "" : `{tu ${hitTuplet}}`
  return Array.from({ length: hits }, (_, index) => ({
    token: `${articulation}${index === 0 && slot.accent ? "{ac}" : ""}.${hitDuration}${tupletProp}`,
    lyric: slot.hand,
  }))
}

const texString = (text: string): string =>
  `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "\\r").replace(/\n/g, "\\n")}"`

/**
 * The exercise as alphaTex: a percussion track with the sticking in `\lyrics`,
 * accents on the notes, grace beats before flams and drags, tuplets on their
 * beats and rests where the pattern rests. Throws when a bar does not fill its
 * meter.
 */
export function toAlphaTex(source: Exercise): string {
  if (source.bars.length === 0) throw new Error("An exercise needs at least one bar.")
  const lyrics: string[] = []
  const used = new Set<Voice>()
  const bars = source.bars.map((bar, index) => {
    const expected = barSlots(source.meter, bar.subdivision)
    if (bar.strokes.length !== expected)
      throw new Error(
        `Bar ${index + 1} has ${bar.strokes.length} slots, and ${source.meter.numerator}/${source.meter.denominator} in ${bar.subdivision} needs ${expected}.`,
      )
    const beats: string[] = []
    for (const slot of bar.strokes) {
      if (slot === null) {
        beats.push(restBeat(bar.subdivision).token)
        continue
      }
      if (slot.grace !== "none") used.add(voiceOf(source, otherHand(slot.hand)).voice)
      used.add(voiceOf(source, slot.hand).voice)
      for (const beat of [...graceBeats(source, slot), ...mainBeats(source, slot, bar.subdivision)]) {
        beats.push(beat.token)
        if (beat.lyric !== null) lyrics.push(beat.lyric)
      }
    }
    return beats.join(" ")
  })

  const track = [...used].every((voice) => voice === "snare") ? "Snare" : "Drums"
  const meter =
    source.meter.numerator === 4 && source.meter.denominator === 4
      ? undefined
      : `\\ts ${source.meter.numerator} ${source.meter.denominator}`
  if (meter !== undefined) bars[0] = `${meter} ${bars[0]}`

  const lines = [
    `\\title ${texString(source.title)}`,
    `\\tempo ${source.tempo}`,
    `\\track "${track}"`,
    "\\instrument percussion",
    "\\clef neutral",
    "\\articulation defaults",
    ".",
  ]
  if (lyrics.length > 0) lines.push(`\\lyrics "${lyrics.join(" ")}"`)
  lines.push(`${bars.join(" |\n")} |`)
  return lines.join("\n")
}
