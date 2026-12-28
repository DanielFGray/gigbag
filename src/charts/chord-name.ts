/**
 * Names the chord a set of notes makes, the reverse of `spell`: every root with
 * every quality below is spelled, and the simplest spelling that holds exactly
 * the notes heard wins. The lowest note is the bass, written after a slash when
 * it is not the root. Pure.
 */
import { spell, spellNote, type PitchClass, type Spelling } from "./spelling.ts"

/** Suffixes and how far each is from a plain triad. On a tie the earlier one wins. */
const QUALITIES: ReadonlyArray<readonly [suffix: string, cost: number]> = [
  ["", 0],
  ["m", 0],
  ["5", 0],
  ["7", 1],
  ["m7", 1],
  ["maj7", 1],
  ["sus4", 1],
  ["dim", 1],
  ["aug", 1],
  ["sus2", 1.2],
  ["m7b5", 1.5],
  ["dim7", 1.5],
  ["6", 2],
  ["m6", 2],
  ["7sus4", 2],
  ["add9", 2],
  ["madd9", 2],
  ["9", 2.5],
  ["maj9", 2.5],
  ["m9", 2.5],
  ["m(maj7)", 3],
  ["6/9", 3],
  ["add11", 3],
  ["11", 3.5],
  ["m11", 3.5],
  ["13", 4],
  ["maj13", 4],
  ["m13", 4],
]

/** What each tone a name has and the notes lack costs: a missing 5th is common, but it is still a guess. */
const NO_FIFTH_COST = 2.5
const NO_THIRD_COST = 1
const NO_EXTENSION_COST = 0.25
/** A bass on another note of the chord (an inversion). */
const INVERSION_COST = 3
/**
 * A bass outside the chord above it (C/D). Above `INVERSION_COST` plus a 7th, so
 * that C7/Bb is not read as C/Bb; below it plus an added tone, so that C/D is
 * not read as Cadd9/D.
 */
const OUTSIDE_BASS_COST = 4.5

/** Root names by pitch class, for a chord with a major 3rd or none, and with a minor 3rd. */
const MAJOR_ROOTS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
const MINOR_ROOTS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"]

/** The letters a bass outside the chord sits above the root's, by semitones: C/Bb, C/F#. */
const OUTSIDE_BASS_STEPS = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6]

type Template = {
  readonly root: PitchClass
  readonly name: string
  /** The root's name with the chord's mode, which says whether to spell the bass with sharps or flats. */
  readonly key: string
  readonly spelling: Spelling
  readonly cost: number
}

const TEMPLATES: ReadonlyArray<Template> = QUALITIES.flatMap(([suffix, cost]) => {
  const minor = spell(`C${suffix}`)!.tones.get(3) === 3
  return (minor ? MINOR_ROOTS : MAJOR_ROOTS).map((rootName, root) => ({
    root,
    name: rootName + suffix,
    key: minor ? `${rootName}m` : rootName,
    spelling: spell(rootName + suffix)!,
    cost,
  }))
})

type Candidate = { readonly name: string; readonly cost: number }

/**
 * The name of the chord that `pitches` (MIDI keys, in any order) make, or null
 * when there are fewer than three notes or no name holds them.
 */
export function nameChord(pitches: ReadonlyArray<number>): string | null {
  if (pitches.length < 3) return null
  const [low, ...above] = [...pitches].sort((a, b) => a - b)
  const bass = pitchClass(low!)
  const upper = new Set(above.map(pitchClass))
  const sounding = new Set([bass, ...upper])
  // A bass heard only at the bottom can be a note outside the chord above it.
  const outside = !upper.has(bass) && upper.size >= 3

  // Roots nearest above the bass first, so a tie goes to the one the bass names.
  const candidates = TEMPLATES.toSorted((a, b) => rank(a, bass) - rank(b, bass)).flatMap(
    (template): ReadonlyArray<Candidate> => {
      if (holds(template, sounding)) return [within(template, bass, sounding)]
      if (!outside || !holds(template, upper) || omissionCost(template, upper) > 0) return []
      const step = OUTSIDE_BASS_STEPS[(bass - template.root + 12) % 12]!
      return [
        {
          name: `${template.name}/${spellNote(bass, step, template.key)}`,
          cost: template.cost + OUTSIDE_BASS_COST,
        },
      ]
    },
  )
  return candidates.reduce<Candidate | null>((best, c) => (best && best.cost <= c.cost ? best : c), null)?.name ?? null
}

/** A chord that holds every note, with the bass one of them. */
function within(template: Template, bass: PitchClass, sounding: ReadonlySet<PitchClass>): Candidate {
  const cost = template.cost + omissionCost(template, sounding)
  if (bass === template.root) return { name: template.name, cost }
  const [degree] = [...template.spelling.tones].find(([, semitones]) => (template.root + semitones) % 12 === bass)!
  return {
    name: `${template.name}/${spellNote(bass, (degree - 1) % 7, template.key)}`,
    cost: cost + INVERSION_COST,
  }
}

/** True when the chord has every note in `notes` and `notes` every note the chord needs. */
function holds({ spelling }: Template, notes: ReadonlySet<PitchClass>): boolean {
  if (!spelling.required.every((pc) => notes.has(pc))) return false
  return [...notes].every((pc) => spelling.required.includes(pc) || spelling.optional.includes(pc))
}

function omissionCost({ root, spelling }: Template, notes: ReadonlySet<PitchClass>): number {
  let cost = 0
  for (const [degree, semitones] of spelling.tones) {
    if (notes.has((root + semitones) % 12)) continue
    cost += degree === 5 ? NO_FIFTH_COST : degree === 3 ? NO_THIRD_COST : NO_EXTENSION_COST
  }
  return cost
}

const rank = (template: Template, bass: PitchClass): number => (template.root - bass + 12) % 12

const pitchClass = (midi: number): PitchClass => midi % 12
