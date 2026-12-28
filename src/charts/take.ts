import { beatGroups, type TimeSignature } from "../click/timing.ts"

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

/** Score ticks in a quarter note, a 16th (the slot a take is read in by default) and a dotted quarter. */
const QUARTER = 960
const SLOT = 240
const DOTTED_QUARTER = 1440
/** A bar whose notes sit, on average, this far from their grid points (in slots) is flagged. */
const DRIFT_LIMIT = 0.25

/**
 * The costs of a reading are negative log likelihoods, up to a constant. They
 * were tuned on simulated takes with 5 to 15 ms of timing spread at 84 to
 * 180 BPM, to read a straight take no worse than rounding to 16ths does.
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
}

export type TakeReading = {
  /** A slash staff, or null when no note was played after the count-in. */
  readonly tex: string | null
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
}

/**
 * The rhythm of a take whose notes started `notesMs` after the first beat
 * after the count-in was scheduled to sound (the click engine's Note events).
 * Its delay is the one within half a slot of the expected delay that gives the
 * least-cost reading. Sounds during the count-in are not notes.
 */
export function readTake(
  notesMs: ReadonlyArray<number>,
  { bpm, meters, expectedDelayMs, shift }: TakeOptions,
): TakeReading {
  const msPerTick = 60_000 / bpm / QUARTER
  // Positions in ticks from the first beat, moved by the shift, before the delay is taken off.
  const played = notesMs.map((ms) => ms / msPerTick).filter((tick) => tick > -SLOT / 2)
  const moved = played.map((tick) => tick + shift * SLOT)
  const expected = expectedDelayMs / msPerTick
  const bars = barsOver(meters, (moved[0] ?? 0) - expected - SLOT, (moved.at(-1) ?? 0) - expected + SLOT)
  if (played.length === 0) return { tex: null, delayMs: expectedDelayMs, driftingBars: [], unsureBeats: [] }

  const beats = beatsOf(bars)
  const readAt = (delay: number) =>
    chooseGrids(
      moved.map((tick, i) => ({ at: tick - delay, gap: i === 0 ? Infinity : tick - moved[i - 1]! })),
      beats,
      msPerTick,
    )
  let delay = expected
  let least = Infinity
  for (const offset of DELAY_OFFSETS) {
    const { cost } = readAt(expected + offset * SLOT)
    // A tie, up to rounding error, keeps the delay nearer the expected one.
    if (cost < least - 1e-6) {
      least = cost
      delay = expected + offset * SLOT
    }
  }
  delay += mean(readAt(delay).notes.map((n) => n.at - n.tick))
  const { notes, tuplets, unsure } = readAt(delay)

  // Two notes can snap to one point.
  const starts = [...new Set(notes.map((n) => n.tick))].sort((a, b) => a - b)
  const firstBar = barIndexOf(bars, starts[0]!)
  return {
    tex: slashStaff(starts, bars, tuplets),
    delayMs: delay * msPerTick,
    driftingBars: driftingBars(notes, bars, firstBar),
    // A first note just before a bar line can snap to it, and its own bar is not written.
    unsureBeats: unsure.filter((b) => b.bar >= firstBar).map((b) => ({ bar: b.bar - firstBar, beat: b.index })),
  }
}

/** A bar: where it starts, in ticks from the first beat, and the lengths of its beat groups. */
type Bar = {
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
function barsOver(meters: TakeOptions["meters"], first: number, last: number): ReadonlyArray<Bar> {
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
  for (let i = 0; bars.length === before || bars.at(-1)!.start <= last; i++) {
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
  const quarters = (length: number) => Array<number>(length / QUARTER).fill(QUARTER)
  return bars.flatMap((bar, i) => {
    const lengths =
      bar.meter.denominator <= 4
        ? quarters(bar.length)
        : bar.groups.flatMap((g) => (g % QUARTER === 0 && g % DOTTED_QUARTER !== 0 ? quarters(g) : [g]))
    let start = bar.start
    return lengths.map((length, index) => {
      const beat = { bar: i, index, start, length, barSpan: bar }
      start += length
      return beat
    })
  })
}

type NoteValue = { readonly ticks: number; readonly duration: 1 | 2 | 4 | 8 | 16; readonly dotted: boolean }

/** Note values from longest to shortest. */
const VALUES: ReadonlyArray<NoteValue> = [
  { ticks: 3840, duration: 1, dotted: false },
  { ticks: 2880, duration: 2, dotted: true },
  { ticks: 1920, duration: 2, dotted: false },
  { ticks: 1440, duration: 4, dotted: true },
  { ticks: 960, duration: 4, dotted: false },
  { ticks: 720, duration: 8, dotted: true },
  { ticks: 480, duration: 8, dotted: false },
  { ticks: 240, duration: 16, dotted: false },
]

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

/** A tuplet written in the score: each of its units is `value` with alphaTex's `tu count`. */
type Written = Span & { readonly count: 3 | 5 | 6; readonly unit: number; readonly value: NoteValue }

/**
 * The tuplet written over the beat or its bar, or undefined where the grid does
 * not apply: the beat is not a quarter, or no undotted value writes the pulses
 * (three over 3/4 and five over 5/4 are the meter's own beats).
 */
function tupletAt({ over, count, inTimeOf }: Tuplet, beat: Beat): Written | undefined {
  if (over === "beat" && beat.length !== QUARTER) return undefined
  const { start, length } = over === "beat" ? beat : beat.barSpan
  const value = VALUES.find((v) => !v.dotted && v.ticks === length / inTimeOf)
  return value && { start, length, count, unit: length / count, value }
}

/** A note's position without the delay, and the gap from the note before it, in ticks. */
type Played = { readonly at: number; readonly gap: number }
/** A note and the grid point it snaps to. */
type Snapped = { readonly at: number; readonly tick: number }

/** The least-cost reading of the notes (sorted): one grid for each beat. */
function chooseGrids(played: ReadonlyArray<Played>, beats: ReadonlyArray<Beat>, msPerTick: number) {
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
    beats.map((beat, b) => {
      const tuplet = grid === "16ths" ? undefined : tupletAt(grid, beat)
      if (grid !== "16ths" && tuplet === undefined) return undefined
      const { start, unit } = tuplet ?? { start: beat.start, unit: SLOT }
      return { tuplet, ...snap(byBeat[b]!, start, unit, msPerTick) }
    }),
  )
  const costs = fits.map((ofGrid) => {
    const sounded = new Set(ofGrid.flatMap((fit) => fit?.notes.map((n) => n.tick) ?? []))
    return ofGrid.map((fit, b) => {
      if (fit === undefined) return Infinity
      if (fit.tuplet === undefined) return fit.cost
      const { start, unit, count } = fit.tuplet
      const beat = beats[b]!
      const silent = Array.from({ length: count - 1 }, (_, i) => start + (i + 1) * unit).filter(
        (tick) => tick >= beat.start && tick < beat.start + beat.length && !sounded.has(tick),
      )
      return fit.cost + silent.length * SILENT_POINT_COST
    })
  })

  const overBar = GRIDS.map((grid) => grid !== "16ths" && grid.over === "bar")
  const { path, through, total } = leastCostPath(costs, (from, to, b) => {
    if (from === to) return 0
    // Pulses over a bar start and end at bar lines.
    const insideBar = b < beats.length && beats[b]!.index > 0
    return insideBar && (overBar[from] || overBar[to]) ? Infinity : CHANGE_COST
  })

  const chosen = path.map((g, b) => fits[g]![b]!)
  const notes = chosen.flatMap((fit) => fit.notes)
  const ticksOf = (fit: { readonly notes: ReadonlyArray<Snapped> }) => [...new Set(fit.notes.map((n) => n.tick))].join()
  const unsure = beats.filter((_, b) =>
    fits.some((ofGrid, g) => {
      const other = ofGrid[b]
      if (other === undefined || through[g]![b]! - total >= UNSURE_MARGIN) return false
      return ticksOf(other) !== ticksOf(chosen[b]!)
    }),
  )
  const tuplets = writtenTuplets(
    chosen.flatMap((fit) => fit.tuplet ?? []),
    notes,
  )
  return { cost: total, notes, tuplets, unsure }
}

/**
 * Snaps a beat's notes to the points `unit` ticks apart from `start`. A note
 * costs its distance from its point, or its gap from the note before when that
 * is cheaper: it is then the next string of a strum, and not a note of its own.
 */
function snap(played: ReadonlyArray<Played>, start: number, unit: number, msPerTick: number) {
  const notes: Array<Snapped> = []
  let cost = 0
  for (const { at, gap } of played) {
    const tick = start + Math.round((at - start) / unit) * unit
    const own = Math.min(MAX_NOTE_COST, (((at - tick) * msPerTick) / TIMING_SPREAD_MS) ** 2 / 2)
    const strummed = ((gap * msPerTick) / STRUM_SPREAD_MS) ** 2 / 2
    cost += Math.min(own, strummed)
    if (own <= strummed) notes.push({ at, tick })
  }
  return { cost, notes }
}

/**
 * The cheapest way through the steps, one choice at each (Viterbi's algorithm).
 * `costs[choice][step]` is a choice's own cost, and `change(from, to, step)`
 * the cost of entering `step` with `to` after `from`; the path starts from
 * choice 0 and returns to it after the last step. `through[choice][step]` is
 * the cost of the best path that makes that choice there.
 */
function leastCostPath(
  costs: ReadonlyArray<ReadonlyArray<number>>,
  change: (from: number, to: number, step: number) => number,
) {
  const choices = costs.map((_, choice) => choice)
  const steps = costs[0]!.length
  // The cheapest cost to reach each choice at each step, and to go on from it to the end, its own cost left out.
  const before = costs.map((): Array<number> => [])
  const after = costs.map(() => Array<number>(steps).fill(0))
  const cameFrom: Array<ReadonlyArray<number>> = []
  const enter = (to: number, step: number) => {
    if (step === 0) return { cost: change(0, to, 0), from: 0 }
    const ways = choices.map((from) => before[from]![step - 1]! + costs[from]![step - 1]! + change(from, to, step))
    const cost = Math.min(...ways)
    return { cost, from: ways.indexOf(cost) }
  }
  for (let step = 0; step < steps; step++) {
    const entries = choices.map((to) => enter(to, step))
    entries.forEach((entry, to) => before[to]!.push(entry.cost))
    cameFrom.push(entries.map((entry) => entry.from))
  }
  for (const from of choices) after[from]![steps - 1] = change(from, 0, steps)
  for (let step = steps - 2; step >= 0; step--)
    for (const from of choices)
      after[from]![step] = Math.min(
        ...choices.map((to) => change(from, to, step + 1) + costs[to]![step + 1]! + after[to]![step + 1]!),
      )

  const end = enter(0, steps)
  const path = Array<number>(steps)
  for (let step = steps - 1, choice = end.from; step >= 0; step--) {
    path[step] = choice
    choice = cameFrom[step]![choice]!
  }
  const through = costs.map((own, choice) =>
    own.map((cost, step) => before[choice]![step]! + cost + after[choice]![step]!),
  )
  return { path, total: end.cost, through }
}

/**
 * The tuplets the score shows. A tuplet whose notes all sit on 16ths is written
 * plainly, and a sextuplet whose notes all sit on triplet 8ths as a triplet.
 */
function writtenTuplets(tuplets: ReadonlyArray<Written>, notes: ReadonlyArray<Snapped>): ReadonlyArray<Written> {
  // A tuplet over a bar comes once from each of the bar's beats.
  const spans = new Map(tuplets.map((tuplet) => [tuplet.start, tuplet]))
  return [...spans.values()].flatMap((tuplet): ReadonlyArray<Written> => {
    const offsets = notes.map((n) => n.tick - tuplet.start).filter((offset) => offset > 0 && offset < tuplet.length)
    const allOn = (unit: number) => offsets.every((offset) => offset % unit === 0)
    if (allOn(SLOT)) return []
    const unit = 2 * tuplet.unit
    if (tuplet.count !== 6 || !allOn(unit)) return [tuplet]
    return [{ ...tuplet, count: 3, unit, value: VALUES.find((v) => v.ticks === 2 * tuplet.value.ticks)! }]
  })
}

/**
 * alphaTex for notes starting at `starts` (sorted ticks). Bars before the first
 * note are left out. Each note lasts until the next one, or to the end of its
 * bar for the last.
 */
function slashStaff(starts: ReadonlyArray<number>, bars: ReadonlyArray<Bar>, tuplets: ReadonlyArray<Written>): string {
  const written = bars.slice(barIndexOf(bars, starts[0]!), barIndexOf(bars, starts.at(-1)!) + 1)
  const beats: Array<Array<string>> = written.map(() => [])
  // A note longer than one value continues as tied notes; a rest needs no tie.
  const write = (from: number, to: number, note: boolean) =>
    pieces(from, to, written, tuplets).forEach((piece, i) => {
      // alphaTex puts a tie on the note, and a dot or a tuplet on the beat: `C4{t}.4{d}`.
      const head = note ? (i > 0 ? "C4{t}" : "C4") : "r"
      const effect = piece.tuplet !== undefined ? `{tu ${piece.tuplet}}` : piece.value.dotted ? "{d}" : ""
      beats[piece.bar]!.push(`${head}.${piece.value.duration}${effect}`)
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
