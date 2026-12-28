import type { model } from "@coderline/alphatab"
import { clickOptionsOfTimeSignature, type TimeSignature } from "../click/timing.ts"

/** MIDI ticks in a quarter note, as alphaTab counts them (its MidiUtils.QuarterTime, which it does not export). */
export const TICKS_PER_QUARTER = 960

/**
 * The ticks one beat of the practice grid spans in a bar of this time signature:
 * the written beat in a simple meter, the dotted beat in a compound one, as
 * `clickOptionsOfTimeSignature` maps the meter. The click's `ticksPerClick` and
 * the rhythm labels' beat unit are both this.
 */
export function ticksPerBeatOf({ numerator, denominator }: TimeSignature): number {
  const { subdivision } = clickOptionsOfTimeSignature({ numerator, denominator })
  return ((TICKS_PER_QUARTER * 4) / denominator) * subdivision
}

/** A bar's span in MIDI ticks: `start` is inclusive, `end` is where the next bar starts. */
export type BarTicks = { readonly start: number; readonly end: number }

/** A run of bars, counted from 0, with both ends inclusive. */
export type BarSpan = { readonly first: number; readonly last: number }

/** The playback range of a run of bars, from the first bar's start to the last bar's end. */
export function ticksOfBars(bars: ReadonlyArray<BarTicks>, span: BarSpan): { startTick: number; endTick: number } {
  return { startTick: bars[span.first]!.start, endTick: bars[span.last]!.end }
}

/** Each master bar's span in ticks, from alphaTab's model. */
export function barTicksOf(
  masterBars: ReadonlyArray<{ readonly start: number; calculateDuration(): number }>,
): Array<BarTicks> {
  return masterBars.map((bar) => ({ start: bar.start, end: bar.start + bar.calculateDuration() }))
}

/** The bars a beat selection touches: a selection that covers part of a bar counts that whole bar. */
export function barsOfBeatSpan(span: BeatSpan): BarSpan {
  return { first: span.first.bar, last: span.last.bar }
}

/**
 * The tempo in effect at the start of bar `index`: the nearest tempo marking at or before that bar, since a
 * tempo change is stored on the bar that makes it. Null when no bar up to it has one.
 */
export function tempoAtBar(
  bars: ReadonlyArray<{ readonly tempoAutomations: ReadonlyArray<{ readonly value: number }> }>,
  index: number,
): number | null {
  for (let i = Math.min(index, bars.length - 1); i >= 0; i--) {
    const value = bars[i]!.tempoAutomations[0]?.value
    if (value !== undefined && value > 0) return value
  }
  return null
}

/** A span written for a reader, which counts bars from 1: "Bar 3" or "Bars 3–4". */
export function barsLabel(span: BarSpan): string {
  return span.first === span.last ? `Bar ${span.first + 1}` : `Bars ${span.first + 1}–${span.last + 1}`
}

/** Whether two spans name the same bars. Two nulls are the same: no selection. */
export function sameBars(a: BarSpan | null, b: BarSpan | null): boolean {
  return a === b || (a !== null && b !== null && a.first === b.first && a.last === b.last)
}

/** A selected beat's place: its bar and its beat inside its voice, both counted from 0, and how many beats the voice holds. */
export type BeatPlace = { readonly bar: number; readonly beat: number; readonly beatCount: number }

/** A selection by beat: the first and the last beat it covers, both inclusive. */
export type BeatSpan = { readonly first: BeatPlace; readonly last: BeatPlace }

/** The part of alphaTab's beat model a selection reads. */
type BeatLike = {
  readonly index: number
  readonly voice: {
    readonly beats: ReadonlyArray<unknown>
    readonly bar: { readonly masterBar: { readonly index: number } }
  }
}

/** The span from a selection's first beat to its last. The beat count is what tells the last beat of a bar from a middle one. */
export function beatSpanOf(startBeat: BeatLike, endBeat: BeatLike): BeatSpan {
  return { first: placeOf(startBeat), last: placeOf(endBeat) }
}

/**
 * A beat span written for a reader, counting bars and beats from 1. A span
 * that starts on a bar's first beat and ends on its last reads as bars ("Bar 3",
 * "Bars 3–5"); any other span names its beats ("Bar 3, beats 1–2").
 */
export function selectionLabel(span: BeatSpan): string {
  const { first, last } = span
  if (first.beat === 0 && last.beat === last.beatCount - 1) {
    return barsLabel({ first: first.bar, last: last.bar })
  }
  if (first.bar !== last.bar) {
    return `${barLabel(first.bar)} beat ${first.beat + 1} – ${barLabel(last.bar)} beat ${last.beat + 1}`
  }
  const beats = first.beat === last.beat ? `beat ${first.beat + 1}` : `beats ${first.beat + 1}–${last.beat + 1}`
  return `${barLabel(first.bar)}, ${beats}`
}

function barLabel(bar: number): string {
  return barsLabel({ first: bar, last: bar })
}

function placeOf(beat: BeatLike): BeatPlace {
  return { bar: beat.voice.bar.masterBar.index, beat: beat.index, beatCount: beat.voice.beats.length }
}

/** Whether two selections name the same beats. Two nulls are the same: no selection. */
export function sameBeats(a: BeatSpan | null, b: BeatSpan | null): boolean {
  return a === b || (a !== null && b !== null && samePlace(a.first, b.first) && samePlace(a.last, b.last))
}

function samePlace(a: BeatPlace, b: BeatPlace): boolean {
  return a.bar === b.bar && a.beat === b.beat && a.beatCount === b.beatCount
}

/**
 * The meter of a master bar of a finished score, with the beat groups the
 * score writes for it: its beaming rule, or the nearest earlier bar's, as
 * alphaTab carries it on, when the rule's groups fill this bar.
 */
export function barTimeSignature(bar: model.MasterBar): TimeSignature {
  const meter = { numerator: bar.timeSignatureNumerator, denominator: bar.timeSignatureDenominator }
  let ruled: model.MasterBar | null = bar
  while (ruled !== null && !ruled.beamingRules) ruled = ruled.previousMasterBar
  const sixteenths = (meter.numerator * 16) / meter.denominator
  // A rule gives group sizes in notes of its duration (4, 8, 16 or 32); take the coarsest that fills the bar.
  const grouping = [...(ruled?.beamingRules?.groups ?? [])]
    .sort(([a], [b]) => a - b)
    .map(([duration, sizes]) => sizes.map((size) => (size * 16) / duration))
    .find((groups) => groups.every(Number.isInteger) && groups.reduce((sum, g) => sum + g, 0) === sixteenths)
  return grouping === undefined ? meter : { ...meter, grouping }
}
