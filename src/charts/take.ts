import { Schema } from "effect"
import { beatGroups, type TimeSignature } from "../click/timing.ts"
import { TICKS_PER_QUARTER } from "./score-bars.ts"
import { unchanged } from "./spelling.ts"

/**
 * Reading a take's rhythm: the notes of a recording played to the click become
 * a slash staff in alphaTex, in bars of the meters given, counted from the
 * first beat after the click's count-in.
 *
 * Each beat is read on 16ths or on a tuplet grid (triplet 8ths, quintuplet or
 * sextuplet 16ths), and a bar can be read as 3 or 5 even pulses. The grids of
 * the whole take are chosen together, as the least-cost path through its
 * beats: a note costs its distance from the nearest grid point, a tuplet costs
 * its silent points, and a change of grid has a price, which one stray note
 * cannot pay. Positions are in score ticks, where every grid point is whole.
 */

/** Score ticks in a 16th (the slot a take is read in by default) and in a dotted quarter. */
const SLOT = TICKS_PER_QUARTER / 4
const DOTTED_QUARTER = TICKS_PER_QUARTER * 1.5
/** A bar whose notes sit, on average, this far from their grid points (in slots) is flagged. */
const DRIFT_LIMIT = 0.25

/**
 * The costs of a reading are negative log likelihoods, up to a constant. They
 * were tuned on simulated takes with 5 to 15 ms of timing spread at 84 to
 * 180 BPM, to keep straight takes reading about as well as rounding to 16ths does.
 */
/** The spread of a player's notes around the grid, as a standard deviation. */
const TIMING_SPREAD_MS = 14
/** The spread of the gap from one string of a strum to the next. */
const STRUM_SPREAD_MS = 20
/** The most one note's distance can cost: less than two changes and a silent point, so one stray note cannot make a tuplet. */
const MAX_NOTE_COST = 4.5
/** A change of grid from one beat to the next. A tuplet alone among 16ths pays it twice. */
const CHANGE_COST = 2.2
/** A point of a tuplet with no note on it. */
const SILENT_POINT_COST = 1
/** A beat is unsure when a reading with other note times costs less than this much more. */
const UNSURE_MARGIN = 2
/** The offsets from the expected delay to try, in slots, nearest first. */
const DELAY_OFFSETS = Array.from({ length: 21 }, (_, i) => ((i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2)) / 20)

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
  /**
   * Slots (16ths) to move every note, for a take that read a slot early or
   * late as a whole. The notes move first and the grids are chosen where they
   * land, so a tuplet moved onto a beat reads as one.
   */
  readonly shift: number
  /**
   * How many bars the take was played over, from the first beat after the
   * count-in: exactly these are written, silent ones as rests, and a note that
   * lands outside them is left out. Without it, the staff runs from the bar of
   * the first note to the bar of the last.
   */
  readonly barCount?: number
  /** Beats to read on a grid of the player's choosing, by `bar` and `beat` as `TakeReading.beats` counts them. */
  readonly grids?: ReadonlyArray<BeatGridChoice>
}

/** A grid one beat can be read on: 16ths, or a tuplet of 3, 5 or 6 over the beat. */
export const BeatGrid = Schema.Literals(["16ths", "beat-3", "beat-5", "beat-6"])
export type BeatGrid = typeof BeatGrid.Type
export const BeatGridChoice = Schema.Struct({ bar: Schema.Finite, beat: Schema.Finite, grid: BeatGrid })
export type BeatGridChoice = typeof BeatGridChoice.Type
/** A beat's grid as read, which can be part of 3 or 5 pulses over its bar. */
export type GridName = BeatGrid | "bar-3" | "bar-5"

export type ReadBeat = {
  readonly bar: number
  readonly beat: number
  /** Where the beat starts in its bar, and how long it is, in score ticks. */
  readonly start: number
  readonly length: number
  /** The grid it was read on. */
  readonly grid: GridName
  /** The grids it can be read on instead, its own included. */
  readonly grids: ReadonlyArray<BeatGrid>
}

export type TakeReading = {
  /** A slash staff, or null when no note was played after the count-in. */
  readonly tex: string | null
  /**
   * When each note of the staff was played, in the staff's order (a tied note
   * is not another note): its first string's time, one of the `notesMs` read.
   * `onsetPitches` (charts/onset-pitches) gives each of them its pitches.
   */
  readonly onsetsMs: ReadonlyArray<number>
  /** What `tex` is written from, for `writeStaff` to write it again with other content; null with `tex`. */
  readonly staff: TakeStaff | null
  /** The delay the take's notes show, in ms. */
  readonly delayMs: number
  /** Bars (0 is the phrase's first) whose notes sit between grid points: `drift` is their mean distance from their points, in slots, late positive. */
  readonly driftingBars: ReadonlyArray<{ readonly bar: number; readonly drift: number }>
  /**
   * Beats whose notes fit another grid almost as well, in order: `bar` 0 is the
   * phrase's first and `beat` 0 the bar's first. The beats are quarter notes,
   * except in an odd or compound meter, where a beat group that quarters do not
   * fill is one beat.
   */
  readonly unsureBeats: ReadonlyArray<{ readonly bar: number; readonly beat: number }>
  /** Every beat of the written bars, in order. `bar` and `beat` count as `unsureBeats` does. */
  readonly beats: ReadonlyArray<ReadBeat>
  /** How many notes landed outside the `barCount` bars and were left out. */
  readonly outside: number
}

/** The notes of a take placed in bars: where each starts, in ticks from the first beat, and the tuplets they are written in. */
export type TakeStaff = {
  readonly starts: ReadonlyArray<number>
  readonly bars: ReadonlyArray<Bar>
  readonly tuplets: ReadonlyArray<Written>
  readonly msPerTick: number
  /** The bars to write: `count` of `bars` from index `from`. */
  readonly from: number
  readonly count: number
}

/**
 * The staff of a reading with a chord name above each note that has one:
 * `chords` holds a name, or null, for each of `onsetsMs` (`nameChord` in
 * charts/chord-name gives them), written as `writeStaff` writes them. Null when
 * the reading has no staff.
 */
export function takeTex({ staff }: TakeReading, chords: ReadonlyArray<string | null>): string | null {
  return staff && writeStaff(staff, { ...SLASH_STAFF, chords })
}

/**
 * The rhythm of a take whose notes started `notesMs` after the first beat
 * after the count-in was scheduled to sound (the click engine's Note events).
 * Its delay is the one within half a slot of the expected delay that gives the
 * least-cost reading. Sounds during the count-in are not notes.
 */
export function readTake(
  notesMs: ReadonlyArray<number>,
  { bpm, meters, expectedDelayMs, shift, barCount, grids = [] }: TakeOptions,
): TakeReading {
  const msPerTick = 60_000 / bpm / TICKS_PER_QUARTER
  // Positions in ticks from the first beat, moved by the shift, before the delay is taken off.
  const played = notesMs.filter((ms) => ms / msPerTick > -SLOT / 2)
  const moved = played.map((ms) => ms / msPerTick + shift * SLOT)
  const expected = expectedDelayMs / msPerTick
  const last = (moved.at(-1) ?? 0) - expected + SLOT
  const bars = barsOver(meters, (moved[0] ?? 0) - expected - SLOT, last, barCount ?? 0)
  if (played.length === 0)
    return {
      tex: null,
      staff: null,
      onsetsMs: [],
      delayMs: expectedDelayMs,
      driftingBars: [],
      unsureBeats: [],
      beats: [],
      outside: 0,
    }

  const beats = beatsOf(bars)
  // The bar `grids` count from: the first after the count-in with `barCount`, else the first the take writes when
  // no grid is told, which is the reading whose `beats` a grid is chosen from.
  const untold =
    barCount === undefined && grids.length > 0
      ? readTake(notesMs, { bpm, meters, expectedDelayMs, shift }).staff?.from
      : undefined
  const opening = barIndexOf(bars, 0)
  const counted = untold ?? opening
  const forced = beats.map((beat) => grids.find((g) => g.bar === beat.bar - counted && g.beat === beat.index)?.grid)
  const readAt = (delay: number) =>
    chooseGrids(
      moved.map((tick, i) => ({ at: tick - delay, gap: i === 0 ? Infinity : tick - moved[i - 1]!, ms: played[i]! })),
      beats,
      msPerTick,
      forced,
    )
  let cheapest = readAt(expected)
  let delay = expected
  for (const offset of DELAY_OFFSETS.slice(1)) {
    const trial = readAt(expected + offset * SLOT)
    // A tie, up to rounding error, keeps the delay nearer the expected one.
    if (trial.cost < cheapest.cost - 1e-6) {
      cheapest = trial
      delay = expected + offset * SLOT
    }
  }
  // The offsets are steps; the notes' mean distance from their points gives the rest, inside the same half slot.
  const refined = delay + mean(notesOf(cheapest).map((n) => n.at - n.tick))
  delay = Math.min(expected + SLOT / 2, Math.max(expected - SLOT / 2, refined))
  const reading = readAt(delay)
  const notes = notesOf(reading)

  // Two notes can snap to one point: the point is played when its first note is.
  const firstAt = new Map<number, number>()
  for (const { tick, ms } of notes) firstAt.set(tick, Math.min(ms, firstAt.get(tick) ?? ms))
  const snapped = [...firstAt.keys()].sort((a, b) => a - b)
  const from = barCount === undefined ? barIndexOf(bars, snapped[0]!) : opening
  const count = barCount ?? barIndexOf(bars, snapped.at(-1)!) - from + 1
  const end = bars[from + count - 1]!.start + bars[from + count - 1]!.length
  const starts = snapped.filter((tick) => tick >= bars[from]!.start && tick < end)
  const staff: TakeStaff = { starts, bars, tuplets: writtenTuplets(reading.chosen), msPerTick, from, count }
  const written = ({ bar }: { readonly bar: number }) => bar >= from && bar < from + count
  return {
    tex: writeStaff(staff, SLASH_STAFF),
    staff,
    onsetsMs: starts.map((tick) => firstAt.get(tick)!),
    delayMs: delay * msPerTick,
    driftingBars: driftingBars(notes, bars, from).filter((b) => b.bar >= 0 && b.bar < count),
    // A first note just before a bar line can snap to it, and its own bar is not written.
    unsureBeats: unsureBeats(reading, beats)
      .filter(written)
      .map((b) => ({ bar: b.bar - from, beat: b.index })),
    beats: beats.flatMap((beat, i) =>
      written(beat)
        ? [
            {
              bar: beat.bar - from,
              beat: beat.index,
              start: beat.start - beat.barSpan.start,
              length: beat.length,
              grid: reading.grids[i]!,
              grids: beatGridsOf(beat),
            },
          ]
        : [],
    ),
    outside: snapped.length - starts.length,
  }
}

/** What a staff writes on the notes of a take. */
export type StaffContent = {
  /** The alphaTex before the first bar. */
  readonly header: string
  /** Note `index` in alphaTex, without its duration; `tied` where it goes on from the value before. */
  readonly note: (index: number, tied: boolean) => string
  /** How long note `index` was heard to sound from its start, or undefined to hold it to the next note. */
  readonly soundsMs: (index: number) => number | undefined
  /** A chord name, or null, for each note. */
  readonly chords: ReadonlyArray<string | null>
}

/** alphaTex puts a tie on the note, and a dot or a tuplet on the beat: `C4{t}.4{d}`. */
const SLASH_STAFF: StaffContent = {
  header: "\\staff {slash}",
  note: (_, tied) => (tied ? "C4{t}" : "C4"),
  soundsMs: () => undefined,
  chords: [],
}

/** A bar: where it starts, in ticks from the first beat, and the lengths of its beat groups. */
export type Bar = {
  readonly start: number
  readonly length: number
  readonly meter: TimeSignature
  readonly groups: ReadonlyArray<number>
}

/**
 * The bars that hold ticks `first` to `last`, and one more, because a note can
 * snap to the end of its bar. A shift can move a note before the first beat;
 * the bars there have the first meter.
 */
function barsOver(meters: TakeOptions["meters"], first: number, last: number, count: number): ReadonlyArray<Bar> {
  const barAt = (meter: TimeSignature, start: number): Bar => {
    const groups = beatGroups(meter)
    const slots = (meter.numerator * 16) / meter.denominator
    if (!Number.isInteger(slots) || !groups.every(Number.isInteger))
      throw new Error(`A take is read in 16ths, which cannot hold ${meter.numerator}/${meter.denominator}.`)
    return { start, length: slots * SLOT, meter, groups: groups.map((group) => group * SLOT) }
  }
  const opening = barAt(meters[0], 0)
  const before = Math.max(0, Math.ceil(-first / opening.length))
  const bars = Array.from({ length: before }, (_, i) => ({ ...opening, start: (i - before) * opening.length }))
  let start = 0
  for (let i = 0; bars.length - before <= Math.max(0, count - 1) || bars.at(-1)!.start <= last; i++) {
    const bar = barAt(meters[Math.min(i, meters.length - 1)]!, start)
    bars.push(bar)
    start += bar.length
  }
  return bars
}

const barIndexOf = (bars: ReadonlyArray<Bar>, tick: number): number => bars.findLastIndex((bar) => bar.start <= tick)

type Span = { readonly start: number; readonly length: number }

/** A beat that chooses its grid: its bar, its place in the bar, and its ticks. */
type Beat = Span & { readonly bar: number; readonly index: number; readonly barSpan: Span }

/**
 * The beats of the bars: the quarter notes of a meter that counts them, or else
 * the quarters of each beat group. A group of dotted beats, or one that
 * quarters do not fill, is one beat. No beat crosses a bar line.
 */
function beatsOf(bars: ReadonlyArray<Bar>): ReadonlyArray<Beat> {
  const quarters = (length: number) => Array<number>(length / TICKS_PER_QUARTER).fill(TICKS_PER_QUARTER)
  return bars.flatMap((bar, i) => {
    const lengths =
      bar.meter.denominator <= 4
        ? quarters(bar.length)
        : bar.groups.flatMap((g) => (g % TICKS_PER_QUARTER === 0 && g % DOTTED_QUARTER !== 0 ? quarters(g) : [g]))
    let start = bar.start
    return lengths.map((length, index) => {
      const beat = { bar: i, index, start, length, barSpan: bar }
      start += length
      return beat
    })
  })
}

type NoteValue = { readonly ticks: number; readonly duration: 1 | 2 | 4 | 8 | 16; readonly dotted: boolean }

const plain = (duration: NoteValue["duration"]): NoteValue => ({
  ticks: (4 * TICKS_PER_QUARTER) / duration,
  duration,
  dotted: false,
})
const dotted = (duration: NoteValue["duration"]): NoteValue => ({
  ticks: (6 * TICKS_PER_QUARTER) / duration,
  duration,
  dotted: true,
})

/** Note values from longest to shortest. */
const VALUES = [plain(1), dotted(2), plain(2), dotted(4), plain(4), dotted(8), plain(8), plain(16)]

/** `count` even notes over a beat or a bar, in the time of `inTimeOf` written values. */
type Tuplet = { readonly over: "beat" | "bar"; readonly count: 3 | 5 | 6; readonly inTimeOf: 2 | 4 }

/** The grids a beat can be read on. On a tie the earlier one wins. */
const GRIDS: ReadonlyArray<"16ths" | Tuplet> = [
  "16ths",
  { over: "beat", count: 3, inTimeOf: 2 },
  { over: "beat", count: 5, inTimeOf: 4 },
  { over: "beat", count: 6, inTimeOf: 4 },
  { over: "bar", count: 3, inTimeOf: 2 },
  { over: "bar", count: 5, inTimeOf: 4 },
]

const gridName = (grid: (typeof GRIDS)[number]): GridName =>
  grid === "16ths" ? grid : (`${grid.over}-${grid.count}` as GridName)

const beatGridsOf = (beat: Beat): ReadonlyArray<BeatGrid> =>
  GRIDS.flatMap((grid) =>
    grid === "16ths" || (grid.over === "beat" && tupletAt(grid, beat) !== undefined)
      ? [gridName(grid) as BeatGrid]
      : [],
  )

/** A tuplet written in the score: each of its units is `value` with alphaTex's `tu count`. */
export type Written = Span & { readonly count: 3 | 5 | 6; readonly unit: number; readonly value: NoteValue }

/**
 * The tuplet written over the beat or its bar, or undefined where the grid does
 * not apply: the beat is not a quarter, or no undotted value writes the pulses
 * (three over 3/4 and five over 5/4 are the meter's own beats).
 */
function tupletAt({ over, count, inTimeOf }: Tuplet, beat: Beat): Written | undefined {
  if (over === "beat" && beat.length !== TICKS_PER_QUARTER) return undefined
  const { start, length } = over === "beat" ? beat : beat.barSpan
  const value = VALUES.find((v) => !v.dotted && v.ticks === length / inTimeOf)
  return value && { start, length, count, unit: length / count, value }
}

/** A note's position without the delay, the gap from the note before it, both in ticks, and its time as given. */
type Played = { readonly at: number; readonly gap: number; readonly ms: number }
/** A note and the grid point it snaps to. */
type Snapped = { readonly at: number; readonly tick: number; readonly ms: number }

/** A beat read on one grid: its notes, what they cost there, and the tuplet when the grid is one. */
type Fit = { readonly tuplet: Written | undefined; readonly cost: number; readonly notes: ReadonlyArray<Snapped> }

/** The least-cost reading of a take at one delay, with the costs it was chosen from, by grid and then beat. */
type Reading = {
  readonly cost: number
  /** Each beat on its grid. */
  readonly chosen: ReadonlyArray<Fit>
  /** The name of each beat's grid. */
  readonly grids: ReadonlyArray<GridName>
  readonly fits: ReadonlyArray<ReadonlyArray<Fit | undefined>>
  readonly costs: ReadonlyArray<ReadonlyArray<number>>
  /** The cheapest cost to reach each grid at each beat, the beat's own cost left out. */
  readonly before: ReadonlyArray<ReadonlyArray<number>>
}

const notesOf = (reading: Reading): ReadonlyArray<Snapped> => reading.chosen.flatMap((fit) => fit.notes)

/**
 * The least-cost reading of the notes (sorted): one grid for each beat, the
 * `forced` one where a beat has one that applies to it.
 */
function chooseGrids(
  played: ReadonlyArray<Played>,
  beats: ReadonlyArray<Beat>,
  msPerTick: number,
  forced: ReadonlyArray<BeatGrid | undefined>,
): Reading {
  const byBeat = beats.map((): Array<Played> => [])
  let current = 0
  for (const note of played) {
    while (current + 1 < beats.length && beats[current + 1]!.start <= note.at) current++
    byBeat[current]!.push(note)
  }

  // Every beat read on every grid; undefined where the grid does not apply. A
  // grid's points include both ends of its beat, so a note a little before a
  // beat snaps to it whichever grid each of the two beats has.
  const fits = GRIDS.map((grid) =>
    beats.map((beat, b): Fit | undefined => {
      const tuplet = grid === "16ths" ? undefined : tupletAt(grid, beat)
      if (grid !== "16ths" && tuplet === undefined) return undefined
      const { start, unit } = tuplet ?? { start: beat.start, unit: SLOT }
      return { tuplet, ...snap(byBeat[b]!, start, unit, msPerTick) }
    }),
  )
  const applies = beats.map((beat, b) => (beatGridsOf(beat).includes(forced[b]!) ? forced[b] : undefined))
  const costs = fits.map((ofGrid, g) => {
    const sounded = new Set(ofGrid.flatMap((fit) => fit?.notes.map((n) => n.tick) ?? []))
    return ofGrid.map((fit, b) => {
      if (fit === undefined || (applies[b] !== undefined && applies[b] !== gridName(GRIDS[g]!))) return Infinity
      if (fit.tuplet === undefined) return fit.cost
      const { start, unit, count } = fit.tuplet
      const beat = beats[b]!
      const silent = Array.from({ length: count - 1 }, (_, i) => start + (i + 1) * unit).filter(
        (tick) => tick >= beat.start && tick < beat.start + beat.length && !sounded.has(tick),
      )
      return fit.cost + silent.length * SILENT_POINT_COST
    })
  })

  const { path, total, before } = leastCostPath(costs, beats)
  return {
    cost: total,
    chosen: path.map((g, b) => fits[g]![b]!),
    grids: path.map((g) => gridName(GRIDS[g]!)),
    fits,
    costs,
    before,
  }
}

const OVER_BAR = GRIDS.map((grid) => grid !== "16ths" && grid.over === "bar")

/** The cost of entering beat `b` on grid `to` after grid `from`; `b` is `beats.length` after the last beat. */
function changeCost(beats: ReadonlyArray<Beat>, from: number, to: number, b: number): number {
  if (from === to) return 0
  // Pulses over a bar start and end at bar lines.
  const insideBar = b < beats.length && beats[b]!.index > 0
  return insideBar && (OVER_BAR[from] || OVER_BAR[to]) ? Infinity : CHANGE_COST
}

/**
 * Snaps a beat's notes to the points `unit` ticks apart from `start`. A note
 * costs its distance from its point, or its gap from the note before when that
 * is cheaper: it is then the next string of a strum, and not a note of its own.
 */
function snap(played: ReadonlyArray<Played>, start: number, unit: number, msPerTick: number) {
  const notes: Array<Snapped> = []
  let cost = 0
  for (const { at, gap, ms } of played) {
    const tick = start + Math.round((at - start) / unit) * unit
    const own = Math.min(MAX_NOTE_COST, (((at - tick) * msPerTick) / TIMING_SPREAD_MS) ** 2 / 2)
    const strummed = ((gap * msPerTick) / STRUM_SPREAD_MS) ** 2 / 2
    cost += Math.min(own, strummed)
    if (own <= strummed) notes.push({ at, tick, ms })
  }
  return { cost, notes }
}

/**
 * The cheapest way through the beats, one grid at each (Viterbi's algorithm).
 * `costs[grid][beat]` is a beat's own cost on a grid. The path starts from
 * 16ths and returns to them after the last beat.
 */
function leastCostPath(costs: Reading["costs"], beats: ReadonlyArray<Beat>) {
  const before = costs.map((): Array<number> => [])
  const cameFrom: Array<ReadonlyArray<number>> = []
  const enter = (to: number, b: number) => {
    if (b === 0) return { cost: changeCost(beats, 0, to, 0), from: 0 }
    const ways = costs.map((own, from) => before[from]![b - 1]! + own[b - 1]! + changeCost(beats, from, to, b))
    const cost = Math.min(...ways)
    return { cost, from: ways.indexOf(cost) }
  }
  for (let b = 0; b < beats.length; b++) {
    const entries = costs.map((_, to) => enter(to, b))
    entries.forEach((entry, to) => before[to]!.push(entry.cost))
    cameFrom.push(entries.map((entry) => entry.from))
  }
  const end = enter(0, beats.length)
  const path = Array<number>(beats.length)
  for (let b = beats.length - 1, grid = end.from; b >= 0; b--) {
    path[b] = grid
    grid = cameFrom[b]![grid]!
  }
  return { path, total: end.cost, before }
}

/** The beats where another grid, with the best path through it, puts the notes elsewhere for little more. */
function unsureBeats({ cost, chosen, fits, costs, before }: Reading, beats: ReadonlyArray<Beat>): ReadonlyArray<Beat> {
  // The cheapest cost to go on from each grid at each beat to the end, the beat's own cost left out.
  const after = costs.map((_, from) => {
    const toEnd = Array<number>(beats.length)
    toEnd[beats.length - 1] = changeCost(beats, from, 0, beats.length)
    return toEnd
  })
  for (let b = beats.length - 2; b >= 0; b--)
    for (const [from, toEnd] of after.entries())
      toEnd[b] = Math.min(
        ...costs.map((own, to) => changeCost(beats, from, to, b + 1) + own[b + 1]! + after[to]![b + 1]!),
      )
  const ticksOf = (fit: Fit) => [...new Set(fit.notes.map((n) => n.tick))].join()
  return beats.filter((_, b) =>
    fits.some((ofGrid, g) => {
      const other = ofGrid[b]
      if (other === undefined) return false
      if (before[g]![b]! + costs[g]![b]! + after[g]![b]! - cost >= UNSURE_MARGIN) return false
      return ticksOf(other) !== ticksOf(chosen[b]!)
    }),
  )
}

/**
 * The tuplets the score shows. A tuplet whose notes all sit on 16ths is written
 * plainly, and a sextuplet whose notes all sit on triplet 8ths as a triplet.
 */
function writtenTuplets(chosen: Reading["chosen"]): ReadonlyArray<Written> {
  // Only a tuplet's own beats put notes inside it; a tuplet over a bar has several.
  const spans = new Map<number, { readonly tuplet: Written; readonly offsets: Array<number> }>()
  for (const { tuplet, notes } of chosen) {
    if (tuplet === undefined) continue
    const span = spans.get(tuplet.start) ?? { tuplet, offsets: [] }
    spans.set(tuplet.start, span)
    for (const { tick } of notes) if (tick < tuplet.start + tuplet.length) span.offsets.push(tick - tuplet.start)
  }
  return [...spans.values()].flatMap(({ tuplet, offsets }): ReadonlyArray<Written> => {
    const allOn = (unit: number) => offsets.every((offset) => offset % unit === 0)
    if (allOn(SLOT)) return []
    const unit = 2 * tuplet.unit
    if (tuplet.count !== 6 || !allOn(unit)) return [tuplet]
    return [{ ...tuplet, count: 3, unit, value: VALUES.find((v) => v.ticks === 2 * tuplet.value.ticks)! }]
  })
}

/**
 * alphaTex for the notes of a take. Bars before the first note are left out.
 * Each note lasts until the next one, or to the end of its bar for the last.
 * Where it stops sounding a 16th or more before that, a rest follows it from
 * the grid point nearest its end; a shorter gap is how a note is let go. A
 * chord name is written where it changes the chord sounding, the last one
 * written (`unchanged` in charts/spelling); a note with no name does not end it.
 */
export function writeStaff(
  { starts, bars, tuplets, msPerTick, from, count }: TakeStaff,
  { header, note, soundsMs, chords }: StaffContent,
): string {
  const written = bars.slice(from, from + count)
  const beats: Array<Array<string>> = written.map(() => [])
  // A note longer than one value continues as tied notes; a rest needs no tie.
  const write = (from: number, to: number, index: number | null, chord: string | null) =>
    pieces(from, to, written, tuplets).forEach((piece, i) => {
      const head = index === null ? "r" : note(index, i > 0)
      // alphaTex puts a dot, a tuplet or a chord name on the beat: `C4.4{d ch "Am"}`.
      const effects = [
        ...(piece.tuplet !== undefined ? [`tu ${piece.tuplet}`] : piece.value.dotted ? ["d"] : []),
        ...(i === 0 && chord !== null ? [`ch "${chord}"`] : []),
      ]
      const braces = effects.length > 0 ? `{${effects.join(" ")}}` : ""
      beats[piece.bar]!.push(`${head}.${piece.value.duration}${braces}`)
    })
  const end = written.at(-1)!.start + written.at(-1)!.length
  const opening = starts[0] ?? end
  if (opening > written[0]!.start) write(written[0]!.start, opening, null, null)
  let sounding: string | null = null
  starts.forEach((start, i) => {
    const chord = chords[i] ?? null
    const changes = chord !== null && (sounding === null || !unchanged(sounding, chord))
    if (changes) sounding = chord
    const next = starts[i + 1] ?? end
    const sounds = soundsMs(i)
    // With no end heard, the last note holds to the end of its own bar and not of the bars asked for.
    const bar = bars[barIndexOf(bars, start)]!
    const held = starts[i + 1] ?? bar.start + bar.length
    const stops = sounds === undefined ? held : stopOf(start, start + sounds / msPerTick, next, tuplets)
    write(start, stops, i, changes ? chord : null)
    if (stops < next) write(stops, next, null, null)
  })
  const signature = ({ meter }: Bar) => `\\ts ${meter.numerator} ${meter.denominator}`
  const tex = written.map((bar, i) => {
    const changed = i === 0 || signature(bar) !== signature(written[i - 1]!)
    return [...(changed ? [signature(bar)] : []), ...beats[i]!].join(" ")
  })
  return `${header}\n${tex.join(" | ")}`
}

/** Where a note from `start` that was heard until `heard` is written to stop: a grid point after its start, or `next`. */
function stopOf(start: number, heard: number, next: number, tuplets: ReadonlyArray<Written>): number {
  if (next - heard < SLOT) return next
  const tupletOver = (tick: number) => tuplets.find((t) => tick >= t.start && tick < t.start + t.length)
  const around = tupletOver(heard)
  const nearest =
    around === undefined
      ? Math.round(heard / SLOT) * SLOT
      : around.start + Math.round((heard - around.start) / around.unit) * around.unit
  return Math.min(next, Math.max(nearest, start + (tupletOver(start)?.unit ?? SLOT)))
}

/**
 * The note values that fill `[from, to)`, each with its bar: a tuplet's units
 * inside a tuplet, and between them the longest values the meter allows.
 * Inside a beat group, a value starts only where its length divides the group
 * from its start (twice the undotted length for a dotted value); a longer
 * value starts with a group and ends with one. So the groups stay visible and
 * no value crosses a bar line. An ungrouped bar is one group, where the same
 * rule shows each beat and the middle of the bar.
 */
function pieces(from: number, to: number, bars: ReadonlyArray<Bar>, tuplets: ReadonlyArray<Written>) {
  const out: Array<{ bar: number; value: NoteValue; tuplet?: number }> = []
  for (let at = from; at < to;) {
    const bar = barIndexOf(bars, at)
    // The tuplet that holds `at`, or the next one, where a plain value must end.
    const next = tuplets.find((tuplet) => at < tuplet.start + tuplet.length)
    if (next !== undefined && next.start <= at) {
      out.push({ bar, value: next.value, tuplet: next.count })
      at += next.unit
      continue
    }
    const limit = Math.min(to, next?.start ?? to)
    const { start, groups } = bars[bar]!
    // The start and end of the group that holds `at`, and every group's end.
    let groupStart = start
    let group = 0
    while (groupStart + groups[group]! <= at) groupStart += groups[group++]!
    const ends = groups.map((_, i) => groups.slice(0, i + 1).reduce((sum, g) => sum + g, start))
    const offset = at - groupStart
    const value = VALUES.find(
      (v) =>
        v.ticks <= limit - at &&
        ((offset + v.ticks <= groups[group]! && offset % (v.dotted ? (v.ticks / 3) * 4 : v.ticks) === 0) ||
          (offset === 0 && ends.includes(at + v.ticks))),
    )!
    out.push({ bar, value })
    at += value.ticks
  }
  return out
}

/** Bars whose notes sit, on average, more than `DRIFT_LIMIT` slots from the points they snapped to. */
function driftingBars(notes: ReadonlyArray<Snapped>, bars: ReadonlyArray<Bar>, firstBar: number) {
  const byBar = Map.groupBy(notes, (note) => barIndexOf(bars, note.tick))
  return [...byBar]
    .map(([bar, inBar]) => ({ bar: bar - firstBar, drift: mean(inBar.map((n) => (n.at - n.tick) / SLOT)) }))
    .filter((b) => Math.abs(b.drift) > DRIFT_LIMIT)
}

const mean = (values: ReadonlyArray<number>): number => values.reduce((sum, v) => sum + v, 0) / values.length
