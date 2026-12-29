/**
 * A take as tab in alphaTex (docs/design/take-rhythm.md, "Tab"): the rhythm
 * `readTake` read, the pitches `onsetPitches` heard, a string and fret for each
 * (`fingering`), and the name of each chord (`nameChord`).
 */
import { Schema } from "effect"
import { model } from "@coderline/alphatab"
import { nameChord } from "./chord-name.ts"
import { fingering, Position } from "./fingering.ts"
import type { OnsetPitches } from "./onset-pitches.ts"
import { type TakeReading, writeStaff } from "./take.ts"
import { STANDARD_TUNING } from "./voicing.ts"

export type TakeTab = {
  /** A tab staff, or null when the take has no note. */
  readonly tex: string | null
  /** Heard pitches that no string of the tuning can play beside the others: `onset` indexes `onsetsMs`. */
  readonly leftOut: ReadonlyArray<{ readonly onset: number; readonly pitch: number }>
  /** The strings and frets of each onset, as written. */
  readonly shapes: ReadonlyArray<ReadonlyArray<Position>>
  /** The chord name of each onset, or null. */
  readonly chords: ReadonlyArray<string | null>
}

/** What a person corrected on one note of a take. */
export const TakeFix = Schema.Struct({
  /** Its strings and frets, in place of what was heard; empty for a dead note. */
  shape: Schema.optionalKey(Schema.Array(Position)),
  /** Its chord name, or null for none. */
  chord: Schema.optionalKey(Schema.NullOr(Schema.String)),
})
export type TakeFix = typeof TakeFix.Type

/**
 * Writes a reading as tab. `heard` is `onsetPitches` of the reading's
 * `onsetsMs`, and `tuning` the pitch of each open string of the track, lowest
 * string first. A note with no playable pitch is written as a dead note.
 * `fixes` are a person's corrections, keyed by the note's time in `onsetsMs`.
 */
export function takeTab(
  { staff, onsetsMs }: TakeReading,
  heard: ReadonlyArray<OnsetPitches | null>,
  tuning: ReadonlyArray<number> = STANDARD_TUNING,
  fixes: ReadonlyMap<number, TakeFix> = new Map(),
): TakeTab {
  if (heard.length !== onsetsMs.length)
    throw new Error(`The take has ${onsetsMs.length} notes, and pitches for ${heard.length}.`)
  if (staff === null) return { tex: null, leftOut: [], shapes: [], chords: [] }
  const fixed = onsetsMs.map((ms) => fixes.get(ms))
  const fingered = fingering(
    heard.map((note) => note?.pitches ?? []),
    tuning,
  )
  const shapes = fingered.map((shape, i) => fixed[i]?.shape ?? shape)
  const chords = shapes.map((shape, i) => {
    const renamed = fixed[i]?.chord
    // alphaTex quotes the name.
    if (renamed !== undefined) return renamed?.replace(/["\\]/g, "") || null
    const pitches = fixed[i]?.shape ? shape.map((p) => tuning[p.string]! + p.fret) : (heard[i]?.pitches ?? [])
    return nameChord(pitches)
  })
  // alphaTex counts strings from the highest, which is 1.
  const stringOf = (index: number) => tuning.length - index
  const openStrings = tuning.toReversed().map((pitch) => model.Tuning.getTextForTuning(pitch, true))
  const tex = writeStaff(staff, {
    header: `\\staff {tabs}\n\\tuning ${openStrings.join(" ")}`,
    note: (i, tied) => {
      const tie = tied ? "{t}" : ""
      const notes = shapes[i]!.map((p) => `${p.fret}.${stringOf(p.string)}${tie}`)
      if (notes.length === 0) return `x.${stringOf(0)}${tie}`
      return notes.length === 1 ? notes[0]! : `(${notes.join(" ")})`
    },
    soundsMs: (i) => (shapes[i]!.length === 0 ? undefined : heard[i]?.soundsMs),
    chords,
  })
  const leftOut = heard.flatMap((note, onset) => {
    if (fixed[onset]?.shape) return []
    const played = new Set(shapes[onset]!.map((p) => tuning[p.string]! + p.fret))
    return (note?.pitches ?? []).filter((pitch) => !played.has(pitch)).map((pitch) => ({ onset, pitch }))
  })
  return { tex, leftOut, shapes, chords }
}
