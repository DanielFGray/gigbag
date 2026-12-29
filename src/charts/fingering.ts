/**
 * Where on the neck to play a run of notes and chords: the string and fret of
 * each pitch, chosen for the whole run together as the lowest-cost path through
 * the hand positions that can play each one (Sayegh 1989, the optimum path
 * paradigm; see ATTRIBUTIONS.md). Moving the hand, stretching it and playing
 * high on the neck cost; an open string needs no hand.
 */
import { Schema } from "effect"
import { fingersNeeded } from "./fretting.ts"
import { STANDARD_TUNING } from "./voicing.ts"

/** A place to play a pitch: `string` is an index into the tuning, lowest string 0. */
export const Position = Schema.Struct({ string: Schema.Finite, fret: Schema.Finite })
export type Position = typeof Position.Type

const HIGHEST_FRET = 22
/** The frets a hand covers without moving: its position and the three above. */
const REACH = 3

/** Per fret the hand moves between one note or chord and the next. */
const MOVE_COST = 1
/** Per string the playing moves across, between the middles of one shape and the next. */
const CROSS_COST = 0.2
/** Per fret up the neck of each fretted note: among like paths the lower one, and an open string, wins. */
const HEIGHT_COST = 0.1
/** A shape this many frets wide, a power chord's, is held without stretching. */
const EASY_SPAN = 2
/** Per fret a shape is wider than that. */
const SPAN_COST = 0.5
/** Per unplayed string between two played ones, which the hand has to damp or skip. */
const GAP_COST = 2
/** A shape past the hand's reach or its four fingers: played only when nothing else holds the notes. */
const IMPOSSIBLE_COST = 1000

/**
 * The positions of each entry of `run` (MIDI pitches, in playing order), one
 * per pitch that fits, lowest string first. A string plays one note at a time,
 * so where the pitches of an entry cannot all sit on the neck together, as many
 * as can are kept, lower ones first. `tuning` is the pitch of each open string,
 * lowest string first (add the capo's frets to each). An entry with no pitch
 * that fits gets no position and takes no part in the path.
 */
export function fingering(
  run: ReadonlyArray<ReadonlyArray<number>>,
  tuning: ReadonlyArray<number> = STANDARD_TUNING,
): ReadonlyArray<ReadonlyArray<Position>> {
  const options = run.map((pitches) => shapesOf(pitches, tuning))
  const sounds = options.map((shapes) => shapes[0]!.length > 0)
  const steps = options.filter((_, i) => sounds[i]).map(statesOf)
  // Viterbi: the cheapest way to reach each state, and the state it came from.
  let costs = steps[0]?.map((state) => state.cost) ?? []
  const cameFrom: Array<ReadonlyArray<number>> = []
  for (let i = 1; i < steps.length; i++) {
    const before = steps[i - 1]!
    const entries = steps[i]!.map((state) => {
      let cost = Infinity
      let from = 0
      for (const [j, previous] of before.entries()) {
        const through =
          costs[j]! +
          MOVE_COST * Math.abs(state.hand - previous.hand) +
          CROSS_COST * Math.abs(state.middle - previous.middle)
        if (through < cost) [cost, from] = [through, j]
      }
      return { cost: cost + state.cost, from }
    })
    costs = entries.map((entry) => entry.cost)
    cameFrom.push(entries.map((entry) => entry.from))
  }
  const path = Array<ReadonlyArray<Position>>(steps.length)
  let state = costs.indexOf(Math.min(...costs))
  for (let i = steps.length - 1; i >= 0; i--) {
    path[i] = steps[i]![state]!.shape
    state = cameFrom[i - 1]?.[state] ?? 0
  }
  let step = 0
  return sounds.map((sounding) => (sounding ? path[step++]! : []))
}

/** A shape held at a hand position, with what holding it costs. */
type State = {
  readonly shape: ReadonlyArray<Position>
  readonly hand: number
  readonly middle: number
  readonly cost: number
}

/** Every hand position that can hold each shape. A shape of open strings leaves the hand anywhere. */
function statesOf(shapes: ReadonlyArray<ReadonlyArray<Position>>): ReadonlyArray<State> {
  return shapes.flatMap((shape) => {
    const fretted = shape.filter((p) => p.fret > 0).map((p) => p.fret)
    const lowest = fretted.length === 0 ? HIGHEST_FRET : Math.min(...fretted)
    const highest = fretted.length === 0 ? 1 : Math.max(...fretted)
    const span = Math.max(0, highest - lowest)
    const first = shape[0]!.string
    const last = shape.at(-1)!.string
    const holdCost =
      SPAN_COST * Math.max(0, span - EASY_SPAN) +
      HEIGHT_COST * fretted.reduce((sum, fret) => sum + fret, 0) +
      GAP_COST * (last - first + 1 - shape.length) +
      (span > REACH || fingersNeeded(fretsOf(shape)) > 4 ? IMPOSSIBLE_COST : 0)
    const from = Math.min(lowest, Math.max(1, highest - REACH))
    return Array.from({ length: lowest - from + 1 }, (_, i) => ({
      shape,
      hand: from + i,
      middle: (first + last) / 2,
      cost: holdCost,
    }))
  })
}

/** The shape as `fretting` takes it: a fret or null for each string up to the highest played. */
function fretsOf(shape: ReadonlyArray<Position>): ReadonlyArray<number | null> {
  const frets = Array<number | null>(shape.at(-1)!.string + 1).fill(null)
  for (const { string, fret } of shape) frets[string] = fret
  return frets
}

/**
 * Every way to put the pitches on different strings, or, when there is none,
 * every way to put the most of them there, preferring to leave out the higher.
 * Never empty: with no pitch that fits, the one shape is silent.
 */
function shapesOf(
  pitches: ReadonlyArray<number>,
  tuning: ReadonlyArray<number>,
): ReadonlyArray<ReadonlyArray<Position>> {
  const wanted = [...new Set(pitches)].toSorted((a, b) => a - b)
  for (const kept of subsetsOf(wanted)) {
    const shapes = placementsOf(kept, tuning)
    if (shapes.length > 0) return shapes
  }
  return [[]]
}

/** The subsets of `pitches` (low to high), largest first, and among equals the ones keeping lower pitches. */
function subsetsOf(pitches: ReadonlyArray<number>): ReadonlyArray<ReadonlyArray<number>> {
  // Built from the highest pitch down, so among equal sizes the lower pitches come first.
  const all = pitches.reduceRight<Array<Array<number>>>(
    (subsets, pitch) => [...subsets.map((subset) => [pitch, ...subset]), ...subsets],
    [[]],
  )
  return all.toSorted((a, b) => b.length - a.length)
}

function placementsOf(
  pitches: ReadonlyArray<number>,
  tuning: ReadonlyArray<number>,
): ReadonlyArray<ReadonlyArray<Position>> {
  const found: Array<ReadonlyArray<Position>> = []
  const taken: Array<Position> = []
  const place = (i: number) => {
    if (i === pitches.length) {
      found.push(taken.toSorted((a, b) => a.string - b.string))
      return
    }
    for (const [string, open] of tuning.entries()) {
      const fret = pitches[i]! - open
      if (fret < 0 || fret > HIGHEST_FRET || taken.some((p) => p.string === string)) continue
      taken.push({ string, fret })
      place(i + 1)
      taken.pop()
    }
  }
  place(0)
  return found
}
