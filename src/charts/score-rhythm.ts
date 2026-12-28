/**
 * Rhythm figure labels for each written onset (docs/design/score-practice.md):
 * where in its beat the onset falls, what the written score puts around it,
 * and the shape of the figure it sits in. The labels read the written score
 * only — the onsets' ticks and each bar's time signature — so they are fixed
 * per piece and can be computed once.
 */
import type { model } from "@coderline/alphatab"
import { clickOptionsOfTimeSignature } from "../click/timing.ts"
import { ticksPerBeatOf } from "./score-bars.ts"
import type { ScoreOnset } from "./score-onsets.ts"

/**
 * Where in its beat an onset falls: the beat's counting syllables. A simple
 * meter's beat counts "1 e & a"; a compound meter's dotted beat counts
 * "1 trip let", so its second and third eighths read as triplet positions.
 */
export type PlaceInBeat =
  "on the beat" | "16th e" | "offbeat 8th" | "16th a" | "triplet 2nd" | "triplet 3rd" | "other tuplet"

/** What the written score puts around an onset: the context that changes how its figure must be counted. */
export type RhythmTag = "after a rest" | "after a tie" | "after a long note" | "syncopated" | "first note of a run"

/**
 * The shape of the figure an onset sits in: its written gap before, set
 * against its gap after. "long-short" is a dotted figure's ratio, "triplet
 * feel" an uneven ratio on the beat's triplet grid.
 */
export type RhythmCell = "long-short" | "short-long" | "even" | "triplet feel"

/** The rhythm figure labels of one onset. `cell` is null at the ends of the run, where one neighbour onset is missing. */
export type RhythmLabel = {
  readonly place: PlaceInBeat
  readonly tags: ReadonlyArray<RhythmTag>
  readonly cell: RhythmCell | null
}

/**
 * Labels each onset of a run of onsets, in play order: `labels[i]` labels
 * `onsets[i]`. The run is the array it is given — a practice run's onsets, or
 * a whole piece's — and its edges bound the labels: an onset at an end has no
 * neighbour onset to measure its cell against, "the next beat empty" is
 * judged on the array, and the first onset is the first note of the run.
 */
export function rhythmLabels(onsets: ReadonlyArray<ScoreOnset>): ReadonlyArray<RhythmLabel> {
  const attackedTicks = new Set(onsets.map((onset) => onset.tick))
  // The labels see only the bars their onsets name: a beat beyond the last onset's bar is not written as far as they know, so it is not "empty" there.
  const last = onsets.at(-1)
  const horizon = last === undefined ? 0 : last.tick - last.barTick + barOf(last).calculateDuration()
  return onsets.map((onset, i) => {
    const bar = barOf(onset)
    const meter = { numerator: bar.timeSignatureNumerator, denominator: bar.timeSignatureDenominator }
    const unit = ticksPerBeatOf(meter)
    // A pick-up bar is written short; its onsets sit where the full bar it stands for puts them, like the click counts them.
    const shift = bar.isAnacrusis ? clickOptionsOfTimeSignature(meter).beatsPerBar * unit - bar.calculateDuration() : 0
    const offset = mod(onset.barTick + shift, unit)
    const place = placeInBeat(offset, unit)
    const previous = attacksOf(onset).map((beat) => beat.previousBeat)
    const tags: RhythmTag[] = []
    if (previous.some((beat) => beat?.isRest === true)) tags.push("after a rest")
    if (previous.some(isTiedBeat)) tags.push("after a tie")
    if (previous.some((beat) => beat !== null && !beat.isRest && beat.playbackDuration > unit)) {
      tags.push("after a long note")
    }
    if (
      place !== "on the beat" &&
      onset.tick + unit - offset < horizon &&
      !attackedTicks.has(onset.tick + unit - offset)
    ) {
      tags.push("syncopated")
    }
    if (i === 0) tags.push("first note of a run")
    const gapBefore = i === 0 ? undefined : onset.tick - onsets[i - 1]!.tick
    const gapAfter = i === onsets.length - 1 ? undefined : onsets[i + 1]!.tick - onset.tick
    return { place, tags, cell: cellOf(gapBefore, gapAfter, place) }
  })
}

/** A positive remainder: a grace note before a bar's first beat has a negative offset. */
const mod = (value: number, by: number): number => ((value % by) + by) % by

/**
 * Where an onset at `offset` ticks into its beat falls. Twelve steps name the
 * straight sixteenth grid (0, 3, 6, 9) and the triplet grid (4, 8) on one
 * scale; a step no written figure reaches through them is another division.
 */
const placeInBeat = (offset: number, unit: number): PlaceInBeat => {
  const step = (offset * 12) / unit
  if (!Number.isInteger(step)) return "other tuplet"
  switch (step) {
    case 0:
      return "on the beat"
    case 3:
      return "16th e"
    case 4:
      return "triplet 2nd"
    case 6:
      return "offbeat 8th"
    case 8:
      return "triplet 3rd"
    case 9:
      return "16th a"
    default:
      return "other tuplet"
  }
}

/** The cell an onset sits in: even gaps, an uneven ratio on the triplet grid, or the dotted ratios. */
const cellOf = (gapBefore: number | undefined, gapAfter: number | undefined, place: PlaceInBeat): RhythmCell | null => {
  if (gapBefore === undefined || gapAfter === undefined) return null
  if (gapBefore === gapAfter) return "even"
  if (place === "triplet 2nd" || place === "triplet 3rd") return "triplet feel"
  return gapBefore > gapAfter ? "long-short" : "short-long"
}

/**
 * The onset's beats that start a note here, so the tags read the voice that
 * plays the attack: `ScoreOnset.beats` also lists beats that other voices only
 * sound through, and a beat of tied notes or of rests starts nothing.
 */
const attacksOf = (onset: ScoreOnset): ReadonlyArray<model.Beat> => {
  const here = onset.beats.filter((beat) => beat.playbackStart === onset.barTick)
  const attacking = here.filter(
    (beat) => !beat.isRest && beat.notes.length > 0 && !beat.notes.every((note) => note.isTieDestination),
  )
  // The onset exists because a beat plays here, so the strict filter finds it; the fallbacks only keep a mis-shape from erasing the tags.
  return attacking.length > 0 ? attacking : here.length > 0 ? here : onset.beats
}

/** A written beat that only continues a tie: no note of it starts here. */
const isTiedBeat = (beat: model.Beat | null): boolean =>
  beat !== null && !beat.isRest && beat.notes.length > 0 && beat.notes.every((note) => note.isTieDestination)

/** The master bar an onset's beats are written in: every beat of the onset shares it. */
const barOf = (onset: ScoreOnset): model.MasterBar => onset.beats[0]!.voice.bar.masterBar
