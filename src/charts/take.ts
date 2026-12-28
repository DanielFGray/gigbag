import { beatGroups, type TimeSignature } from "../click/timing.ts"

/**
 * Reading a take's rhythm (docs/adr/0013): the notes of a recording played to
 * the click become a slash staff in alphaTex. The grid is 16th notes, counted
 * from the first beat after the click's count-in, in bars of the meters given.
 */

/** Grid slots per quarter note: 16th notes. */
const SLOTS_PER_QUARTER = 4
/** A bar whose notes sit, on average, this far from their slots (in slots) is flagged. */
const DRIFT_LIMIT = 0.25

export type TakeOptions = {
  /** Quarter notes a minute, as a score's tempo counts them. */
  readonly bpm: number
  /**
   * The meter of each bar from the first beat after the count-in; the last one
   * goes on for as long as the take does. A bar must be a whole number of
   * 16ths, or `readTake` throws.
   */
  readonly meters: readonly [TimeSignature, ...Array<TimeSignature>]
  /**
   * The click-to-recording delay expected before the notes are read, in ms:
   * measured from the count-in clicks when the microphone heard them,
   * otherwise the delay the browser reports. It decides which slot a note
   * belongs to.
   */
  readonly expectedDelayMs: number
  /** Slots to move every note, for a take that read a slot early or late as a whole. */
  readonly shift: number
}

export type TakeReading = {
  /** A slash staff, or null when no note was played after the count-in. */
  readonly tex: string | null
  /** The delay the take's notes show, in ms. */
  readonly delayMs: number
  /** Bars (0 is the phrase's first) whose notes sit between slots: `drift` is their mean distance from their slots, in slots, late positive. */
  readonly driftingBars: ReadonlyArray<{ readonly bar: number; readonly drift: number }>
}

/**
 * The rhythm of a take whose notes started `notesMs` after the first beat
 * after the count-in was scheduled to sound (the click engine's Note events).
 * Its delay is the notes' common offset from the grid (their circular mean, so
 * notes on either side of a slot pull it the same way), placed in the grid
 * slot nearest the expected delay. Sounds during the count-in are not notes.
 */
export function readTake(
  notesMs: ReadonlyArray<number>,
  { bpm, meters, expectedDelayMs, shift }: TakeOptions,
): TakeReading {
  const slotMs = 60_000 / bpm / SLOTS_PER_QUARTER
  // Positions in slots from the first beat, before the delay is taken off.
  const played = notesMs.map((t) => t / slotMs).filter((p) => p > -0.5)
  const delay = nearest(circularMean(played), expectedDelayMs / slotMs)
  const events = joinStrums(played.map((p) => p - delay))
  const slots = events.map((p) => Math.round(p) + shift)
  // Two events half a slot apart can round to one slot.
  const starts = [...new Set(slots)]
  const bars = barsOver(meters, starts[0] ?? 0, starts.at(-1) ?? 0)
  return {
    tex: starts.length === 0 ? null : slashStaff(starts, bars),
    delayMs: delay * slotMs,
    driftingBars: driftingBars(events, slots, shift, bars),
  }
}

/** A bar of the grid: where it starts, in slots from the first beat, and the lengths of its beat groups. */
type Bar = {
  readonly start: number
  readonly length: number
  readonly meter: TimeSignature
  readonly groups: ReadonlyArray<number>
}

/**
 * The bars that hold slots `first` to `last`. A shift can move a note before
 * the first beat; the bars there have the first meter.
 */
function barsOver(meters: TakeOptions["meters"], first: number, last: number): ReadonlyArray<Bar> {
  const barAt = (meter: TimeSignature, start: number): Bar => {
    const groups = beatGroups(meter)
    const length = (meter.numerator * 16) / meter.denominator
    if (!Number.isInteger(length) || !groups.every(Number.isInteger))
      throw new Error(`A take is read in 16ths, which cannot hold ${meter.numerator}/${meter.denominator}.`)
    return { start, length, meter, groups }
  }
  const opening = barAt(meters[0], 0)
  const before = Math.max(0, Math.ceil(-first / opening.length))
  const bars = Array.from({ length: before }, (_, i) => ({ ...opening, start: (i - before) * opening.length }))
  for (let start = 0, i = 0; start <= last; i++) {
    const bar = barAt(meters[Math.min(i, meters.length - 1)]!, start)
    bars.push(bar)
    start += bar.length
  }
  return bars
}

const barIndexOf = (bars: ReadonlyArray<Bar>, slot: number): number => bars.findLastIndex((bar) => bar.start <= slot)

/**
 * alphaTex for notes starting at `starts` (sorted slots). Bars before the first
 * note are left out. Each note lasts until the next one, or to the end of its
 * bar for the last.
 */
function slashStaff(starts: ReadonlyArray<number>, bars: ReadonlyArray<Bar>): string {
  const written = bars.slice(barIndexOf(bars, starts[0]!), barIndexOf(bars, starts.at(-1)!) + 1)
  const beats: Array<Array<string>> = written.map(() => [])
  // A note longer than one value continues as tied notes; a rest needs no tie.
  const write = (from: number, to: number, note: boolean) =>
    pieces(from, to, written).forEach((piece, i) => {
      // alphaTex puts a tie on the note and a dot on the beat: `C4{t}.4{d}`.
      const head = note ? (i > 0 ? "C4{t}" : "C4") : "r"
      beats[piece.bar]!.push(`${head}.${piece.value.duration}${piece.value.dotted ? "{d}" : ""}`)
    })
  if (starts[0]! > written[0]!.start) write(written[0]!.start, starts[0]!, false)
  const end = written.at(-1)!.start + written.at(-1)!.length
  starts.forEach((start, i) => write(start, starts[i + 1] ?? end, true))
  const signature = ({ meter }: Bar) => `\\ts ${meter.numerator} ${meter.denominator}`
  const tex = written.map((bar, i) => {
    const changed = i === 0 || signature(bar) !== signature(written[i - 1]!)
    return [...(changed ? [signature(bar)] : []), ...beats[i]!].join(" ")
  })
  return `\\staff {slash}\n${tex.join(" | ")}`
}

type NoteValue = { readonly slots: number; readonly duration: 1 | 2 | 4 | 8 | 16; readonly dotted: boolean }

/** Note values from longest to shortest, in slots. */
const VALUES: ReadonlyArray<NoteValue> = [
  { slots: 16, duration: 1, dotted: false },
  { slots: 12, duration: 2, dotted: true },
  { slots: 8, duration: 2, dotted: false },
  { slots: 6, duration: 4, dotted: true },
  { slots: 4, duration: 4, dotted: false },
  { slots: 3, duration: 8, dotted: true },
  { slots: 2, duration: 8, dotted: false },
  { slots: 1, duration: 16, dotted: false },
]

/**
 * The note values that fill `[from, to)`, longest first, each with its bar.
 * Inside a beat group, a value starts only where its length divides the group
 * from its start (twice the undotted length for a dotted value); a longer
 * value starts with a group and ends with one. So the groups stay visible and
 * no value crosses a bar line. An ungrouped bar is one group, where the same
 * rule shows each beat and the middle of the bar.
 */
function pieces(from: number, to: number, bars: ReadonlyArray<Bar>) {
  const out: Array<{ bar: number; value: NoteValue }> = []
  for (let at = from; at < to;) {
    const bar = barIndexOf(bars, at)
    const { start, groups } = bars[bar]!
    // The start and end of the group that holds `at`, and every group's end.
    let groupStart = start
    let group = 0
    while (groupStart + groups[group]! <= at) groupStart += groups[group++]!
    const ends = groups.map((_, i) => groups.slice(0, i + 1).reduce((sum, g) => sum + g, start))
    const offset = at - groupStart
    const value = VALUES.find(
      (v) =>
        v.slots <= to - at &&
        ((offset + v.slots <= groups[group]! && offset % (v.dotted ? (v.slots / 3) * 4 : v.slots) === 0) ||
          (offset === 0 && ends.includes(at + v.slots))),
    )!
    out.push({ bar, value })
    at += value.slots
  }
  return out
}

/**
 * Onsets closer than half a slot are one event, kept at the first: the strings
 * of a strum, which no 16th grid can hold apart.
 */
function joinStrums(positions: ReadonlyArray<number>): ReadonlyArray<number> {
  const out: Array<number> = []
  for (const p of positions) if (out.length === 0 || p - out.at(-1)! >= 0.5) out.push(p)
  return out
}

/** Bars whose events sit, on average, more than `DRIFT_LIMIT` slots from the slots they snapped to. */
function driftingBars(
  events: ReadonlyArray<number>,
  slots: ReadonlyArray<number>,
  shift: number,
  bars: ReadonlyArray<Bar>,
) {
  const byBar = new Map<number, Array<number>>()
  events.forEach((p, i) => {
    const bar = barIndexOf(bars, slots[i]!)
    byBar.set(bar, [...(byBar.get(bar) ?? []), p + shift - slots[i]!])
  })
  const first = slots.length === 0 ? 0 : barIndexOf(bars, slots[0]!)
  return [...byBar]
    .map(([bar, offsets]) => ({ bar: bar - first, drift: offsets.reduce((a, b) => a + b, 0) / offsets.length }))
    .filter((b) => Math.abs(b.drift) > DRIFT_LIMIT)
}

/** The mean position of `positions` within a slot, in (-0.5, 0.5], treating a slot as a circle (Fisher, Statistical Analysis of Circular Data, 1993). */
function circularMean(positions: ReadonlyArray<number>): number {
  if (positions.length === 0) return 0
  let x = 0
  let y = 0
  for (const p of positions) {
    x += Math.cos(2 * Math.PI * p)
    y += Math.sin(2 * Math.PI * p)
  }
  return Math.atan2(y, x) / (2 * Math.PI)
}

/** `phase` plus the whole number of slots that puts it nearest `target`. */
function nearest(phase: number, target: number): number {
  return phase + Math.round(target - phase)
}
