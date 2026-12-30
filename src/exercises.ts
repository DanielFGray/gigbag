/**
 * Drum exercises written in music terms, and alphaTex to read them in alphaTab:
 * a stroke (sticking letter, optionally a named limb or kit piece, accent,
 * grace, diddle) on a subdivision fills the bars of an exercise; transforms
 * rotate, invert and displace accents; limb mapping plays the sticking between
 * a pair of limbs on kit voices. Failures are tagged errors, not throws.
 */
import { Effect, Schema, Struct } from "effect"
import { KIT, VOICES } from "./drums.ts"

export class StickingError extends Schema.TaggedError<StickingError, { readonly brand: unique symbol }>()(
  "StickingError",
  { message: Schema.String },
) {}

export class RepeatError extends Schema.TaggedError<RepeatError, { readonly brand: unique symbol }>()("RepeatError", {
  message: Schema.String,
}) {}

export class RotateError extends Schema.TaggedError<RotateError, { readonly brand: unique symbol }>()("RotateError", {
  message: Schema.String,
}) {}

export class DisplaceError extends Schema.TaggedError<DisplaceError, { readonly brand: unique symbol }>()(
  "DisplaceError",
  { message: Schema.String },
) {}

export class AlphaTexError extends Schema.TaggedError<AlphaTexError, { readonly brand: unique symbol }>()(
  "AlphaTexError",
  { message: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {}

export const Hand = Schema.Literals(["R", "L"])
export type Hand = typeof Hand.Type

const otherHand = (hand: Hand): Hand => (hand === "R" ? "L" : "R")

export const Limb = Schema.Literals(["RH", "LH", "RF", "LF"])
export type Limb = typeof Limb.Type

/**
 * The limb each other limb inverts into, hands with hands and feet with feet.
 */
const OPPOSITE_LIMB: Record<Limb, Limb> = { RH: "LH", LH: "RH", RF: "LF", LF: "RF" }

/**
 * The six pairs of limbs a sticking can be played between. The first limb plays
 * R, the second L. The keys are the inventory; the pair union and its value
 * list derive from it.
 */
const PAIR_LIMBS = {
  "RH+LH": { R: "RH", L: "LH" },
  "RF+LF": { R: "RF", L: "LF" },
  "RH+RF": { R: "RH", L: "RF" },
  "LH+LF": { R: "LH", L: "LF" },
  "RH+LF": { R: "RH", L: "LF" },
  "LH+RF": { R: "LH", L: "RF" },
} as const

export type LimbPair = keyof typeof PAIR_LIMBS
export const LIMB_PAIRS: ReadonlyArray<LimbPair> = Struct.keys(PAIR_LIMBS)
export const LimbPair = Schema.Literals(LIMB_PAIRS)

export { VOICES } from "./drums.ts"
export const Voice = Schema.Literals(VOICES)
export type Voice = typeof Voice.Type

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
 * One slot of a pattern. `hand` is the sticking letter: it is what the lyrics
 * spell, what `invert` swaps, and the hand of the grace strokes. `piece` names
 * the limb or kit piece this stroke plays instead of its hand's mapped piece: a
 * limb plays that limb's voice, a voice plays that piece whatever the mapping
 * (unset plays the hand's mapped piece, so an unstroked pair stays one mapping).
 * `accent` plays the stroke loud, `grace` puts one or two grace strokes of the
 * opposite hand on the same piece before it, and `diddle` plays the slot as two
 * strokes of `hand` (the accent on the first).
 */
export const Stroke = Schema.Struct({
  hand: Hand,
  piece: Schema.optional(Schema.Union([Limb, Voice])),
  accent: Schema.Boolean,
  grace: Grace,
  diddle: Schema.Boolean,
})
export type Stroke = typeof Stroke.Type

export type StrokeOptions = {
  readonly accent?: boolean
  readonly grace?: Grace
  readonly diddle?: boolean
  readonly piece?: Limb | Voice
}

/** A plain stroke, or one with a named piece, accent, grace or diddle. */
export function stroke(
  hand: Hand,
  { accent = false, grace = "none", diddle = false, piece }: StrokeOptions = {},
): Stroke {
  return { hand, piece, accent, grace, diddle }
}

/**
 * The strokes a sticking string spells: `R` and `L` are plain strokes, `-` is a
 * rest, and whitespace is ignored. Fails with {@link StickingError} on any other
 * character.
 */
export const sticking = Effect.fnUntraced(function* (text: string) {
  const slots: Array<Stroke | null> = []
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (char === "R" || char === "L") slots.push(stroke(char))
    else if (char === "-") slots.push(null)
    else if (!/\s/.test(char))
      return yield* new StickingError({
        message: `Unexpected sticking character '${char}' at position ${index + 1}; expected R, L, - or whitespace.`,
      })
  }
  return slots
})

/**
 * The subdivisions a pattern can sit on. The keys are the inventory; the
 * subdivision union and its value list derive from it. A plain subdivision's
 * `tuplet` is `undefined`; a triplet's is 3, alphaTex's `{tu n}` numerator with
 * alphaTab's default denominator.
 */
const SUBDIVISION_INFO = {
  quarters: { perQuarter: 1, duration: 4, tuplet: undefined },
  eighths: { perQuarter: 2, duration: 8, tuplet: undefined },
  sixteenths: { perQuarter: 4, duration: 16, tuplet: undefined },
  "thirty-seconds": { perQuarter: 8, duration: 32, tuplet: undefined },
  "eighth-triplets": { perQuarter: 3, duration: 8, tuplet: 3 },
  "sixteenth-triplets": { perQuarter: 6, duration: 16, tuplet: 3 },
}

export type Subdivision = keyof typeof SUBDIVISION_INFO
export const SUBDIVISIONS: ReadonlyArray<Subdivision> = Struct.keys(SUBDIVISION_INFO)
export const Subdivision = Schema.Literals(SUBDIVISIONS)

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

/**
 * The pattern's slots repeated end to end, `times` times. Fails with
 * {@link RepeatError} unless `times` is a whole number of at least one.
 */
export const repeat = Effect.fnUntraced(function* (source: Pattern, times: number) {
  if (!Number.isInteger(times) || times < 1)
    return yield* new RepeatError({
      message: `A pattern repeats a whole number of times, at least once; got ${times}.`,
    })
  return {
    subdivision: source.subdivision,
    strokes: Array.from({ length: times }).flatMap(() => source.strokes),
  }
})

/**
 * Left-rotates the pattern's slots by `by`: the first `by` slots move to the
 * end, as Fig. 1 becomes Fig. 2 in the rudimental permutations. Negative `by`
 * rotates the other way. Fails with {@link RotateError} unless `by` is a whole
 * number of strokes.
 */
export const rotate = Effect.fnUntraced(function* (source: Pattern, by: number) {
  if (!Number.isInteger(by))
    return yield* new RotateError({ message: `A rotation is a whole number of strokes; got ${by}.` })
  const length = source.strokes.length
  if (length === 0) return source
  const shift = ((by % length) + length) % length
  return {
    subdivision: source.subdivision,
    strokes: [...source.strokes.slice(shift), ...source.strokes.slice(0, shift)],
  }
})

/**
 * Swaps R and L on every stroke; rests stay rests and each stroke keeps its
 * ornaments. A stroke that names a limb inverts into the opposite limb, hands
 * with hands and feet with feet; a stroke that names a kit piece keeps it, and
 * only its sticking letter swaps.
 */
export function invert(source: Pattern): Pattern {
  return {
    subdivision: source.subdivision,
    strokes: source.strokes.map((slot) =>
      slot === null
        ? null
        : {
            ...slot,
            hand: otherHand(slot.hand),
            piece: slot.piece === undefined ? undefined : invertPiece(slot.piece),
          },
    ),
  }
}

const isLimb = Schema.is(Limb)

/** A limb piece inverts into the opposite limb; a kit piece is no hand, so it stays. */
const invertPiece = (piece: Limb | Voice): Limb | Voice => (isLimb(piece) ? OPPOSITE_LIMB[piece] : piece)

/**
 * Moves every accent forward `by` strokes among the pattern's strokes, wrapping
 * past the end. Rests are skipped and stay unaccented; positive `by` is later.
 * Fails with {@link DisplaceError} unless `by` is a whole number of strokes.
 */
export const displaceAccent = Effect.fnUntraced(function* (source: Pattern, by: number) {
  if (!Number.isInteger(by))
    return yield* new DisplaceError({ message: `A displacement is a whole number of strokes; got ${by}.` })
  const strokes = source.strokes.flatMap((slot, at) => (slot === null ? [] : [{ at, slot }]))
  if (strokes.length === 0) return source
  const shift = ((by % strokes.length) + strokes.length) % strokes.length
  const accented = new Set(
    strokes.flatMap(({ slot }, index) => (slot.accent ? [(index + shift) % strokes.length] : [])),
  )
  const accentAt = new Map(strokes.map(({ at }, index) => [at, accented.has(index)]))
  return {
    subdivision: source.subdivision,
    strokes: source.strokes.map((slot, at) => (slot === null ? null : { ...slot, accent: accentAt.get(at) === true })),
  }
})

export const Meter = Schema.Struct({
  /** alphaTab's reader (the kit's `readPhrase`) takes numerators from 1 to 32. */
  numerator: Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(32)),
  /** alphaTab's reader takes only these denominators. */
  denominator: Schema.Literals([1, 2, 4, 8, 16, 32, 64, 128]),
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
 * other kit voices (unlisted limbs keep the exercise's voices). A stroke that
 * names a limb follows the new voices for that limb; a stroke that names a kit
 * piece keeps it. Returns a new exercise.
 */
export function mapLimbs(source: Exercise, limbs: LimbPair, voices?: Partial<LimbVoices>): Exercise {
  return voices === undefined ? { ...source, limbs } : { ...source, limbs, voices: { ...source.voices, ...voices } }
}

/** A number of slots one bar of this meter and subdivision needs, or an {@link AlphaTexError}. */
const barSlots = Effect.fnUntraced(function* (meter: Meter, subdivision: Subdivision) {
  const { perQuarter } = SUBDIVISION_INFO[subdivision]
  const slots = (meter.numerator * 4 * perQuarter) / meter.denominator
  if (!Number.isInteger(slots) || slots < 1)
    return yield* new AlphaTexError({
      message: `${meter.numerator}/${meter.denominator} cannot be filled evenly with ${subdivision}.`,
    })
  return slots
})

type WrittenBeat = {
  readonly token: string
  /** The sticking letter, or null for a rest. */
  readonly lyric: string | null
}

/** The kit piece a stroke plays: its named piece, or its hand's piece under the exercise mapping. */
function voiceOf(source: Exercise, slot: Stroke): Voice {
  if (slot.piece === undefined) return source.voices[PAIR_LIMBS[source.limbs][slot.hand]]
  return isLimb(slot.piece) ? source.voices[slot.piece] : slot.piece
}

function restToken(subdivision: Subdivision): string {
  const { duration, tuplet } = SUBDIVISION_INFO[subdivision]
  return `r.${duration}${tuplet === undefined ? "" : `{tu ${tuplet}}`}`
}

/** The stroke a grace beat plays: the opposite hand, on the piece its main stroke plays. */
function graceStrokeOf(source: Exercise, slot: Stroke): Stroke {
  return { hand: otherHand(slot.hand), piece: voiceOf(source, slot), accent: false, grace: "none", diddle: false }
}

function graceBeats(source: Exercise, slot: Stroke): ReadonlyArray<WrittenBeat> {
  const count = GRACE_STROKES[slot.grace]
  if (count === 0) return []
  const grace = graceStrokeOf(source, slot)
  const token = `${KIT[voiceOf(source, grace)].tex}.8{gr}`
  return Array.from({ length: count }, () => ({ token, lyric: grace.hand }))
}

function mainBeats(source: Exercise, slot: Stroke, subdivision: Subdivision): ReadonlyArray<WrittenBeat> {
  const { duration, tuplet } = SUBDIVISION_INFO[subdivision]
  const articulation = KIT[voiceOf(source, slot)].tex
  // A diddle halves the slot into two strokes: the note value halves, while a
  // tuplet keeps its numerator — three in the time of two, whatever the note
  // value — so the tuplet group around the slot stays complete.
  const hits = slot.diddle ? 2 : 1
  const hitDuration = duration * hits
  const tupletProp = tuplet === undefined ? "" : `{tu ${tuplet}}`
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
 * beats and rests where the pattern rests.
 *
 * It first reads the exercise against the model, so a value built by hand
 * cannot carry a meter alphaTab rejects, and fails with {@link AlphaTexError}
 * when it does not fit. It then fails with {@link AlphaTexError} when an
 * exercise needs at least one bar, a bar does not fill its meter exactly, or
 * the meter cannot be filled evenly with a bar's subdivision.
 */
export const toAlphaTex = Effect.fnUntraced(function* (source: Exercise) {
  const checked = yield* Schema.decodeEffect(Exercise)(source).pipe(
    Effect.mapError((cause) => new AlphaTexError({ message: cause.message, cause })),
  )
  if (checked.bars.length === 0) return yield* new AlphaTexError({ message: "An exercise needs at least one bar." })
  const lyrics: string[] = []
  const used = new Set<Voice>()
  const bars: string[] = []
  for (const [index, bar] of checked.bars.entries()) {
    const expected = yield* barSlots(checked.meter, bar.subdivision)
    if (bar.strokes.length !== expected)
      return yield* new AlphaTexError({
        message: `Bar ${index + 1} has ${bar.strokes.length} slots, and ${checked.meter.numerator}/${checked.meter.denominator} in ${bar.subdivision} needs ${expected}.`,
      })
    const beats: string[] = []
    for (const slot of bar.strokes) {
      if (slot === null) {
        beats.push(restToken(bar.subdivision))
        continue
      }
      used.add(voiceOf(checked, slot))
      for (const beat of [...graceBeats(checked, slot), ...mainBeats(checked, slot, bar.subdivision)]) {
        beats.push(beat.token)
        if (beat.lyric !== null) lyrics.push(beat.lyric)
      }
    }
    bars.push(beats.join(" "))
  }

  const track = [...used].every((voice) => voice === "snare") ? "Snare" : "Drums"
  const meter =
    checked.meter.numerator === 4 && checked.meter.denominator === 4
      ? undefined
      : `\\ts ${checked.meter.numerator} ${checked.meter.denominator}`
  if (meter !== undefined) bars[0] = `${meter} ${bars[0]}`

  const lines = [
    `\\title ${texString(checked.title)}`,
    `\\tempo ${checked.tempo}`,
    `\\track "${track}"`,
    "\\instrument percussion",
    "\\clef neutral",
    "\\articulation defaults",
    ".",
  ]
  if (lyrics.length > 0) lines.push(`\\lyrics "${lyrics.join(" ")}"`)
  lines.push(`${bars.join(" |\n")} |`)
  return lines.join("\n")
})
