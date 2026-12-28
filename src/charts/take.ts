import { beatGroups, type TimeSignature } from "../click/timing.ts"

/**
 * Reading a take's rhythm (docs/adr/0013): the notes of a recording played to
 * the click become a slash staff in alphaTex, in bars of the meters given.
 * Each quarter-note beat chooses a grid of 4 (sixteenths), 3 (triplet
 * eighths), 5 (quintuplet sixteenths) or 6 (sextuplet sixteenths) before its
 * notes are snapped; a bar whose onsets all fall on 5 or 3 even pulses gets
 * that tuplet across the bar, when a standard value can write it. A beat a
 * bar line cuts stays on the 16th grid, because a tuplet value cannot cross a
 * bar line. The grids are counted from the first beat after the click's
 * count-in.
 */

/** The grids a beat can choose: notes per quarter note. */
export type BeatSubdivision = 3 | 4 | 5 | 6

/** A note or chord onset in a take. */
export type TakeNote = {
  /** Ms after the first beat after the count-in was scheduled to sound. */
  readonly atMs: number
  /**
   * How strongly the onset sounded, relative to the take's other notes. The
   * grid choice weights its points by this, so a note is judged against the
   * take's typical note; when omitted every note weighs 1.
   */
  readonly strength?: number
}

const SLOTS_PER_QUARTER = 4
/** Score ticks in a 16th-note slot (a quarter note is 960). */
const SLOT_TICKS = 240
const BEAT_TICKS = 960
/** A bar whose notes sit, on average, this far from their slots (in slots) is flagged. */
const DRIFT_LIMIT = 0.25
/**
 * A grid point takes the strongest onset within this many slots. It is just
 * under the spacing between a quintuplet's and a sextuplet's nearest points
 * (4/30 of a slot), so one onset cannot score on two grids' close points.
 */
const MATCH_WINDOW = 1 / 8
/** How far a delay is searched, in slots: half a slot, the slot rounding's reach. */
const DELAY_SEARCH = 1 / 2
const DELAY_STEPS = 25
/** Typical-note weights a grid needs before it beats the 16th default and how far it must lead. */
const MIN_SCORE = 1.5
const MIN_HITS = 2
const MIN_RATIO = 1.5
/** Share of a grid's points that must sound before its choice is certain. */
const SURE_COVERAGE = 0.75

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
  /** Beats whose grid choice was unsure, for the review panel; bar 0 is the phrase's first. */
  readonly unsureBeats: ReadonlyArray<{
    readonly bar: number
    readonly beat: number
    readonly subdivision: BeatSubdivision
  }>
}

/** An onset's position in slots from the first beat, and how strongly it sounded. */
type Sounded = { readonly pos: number; readonly strength: number }
/** An onset's position within its beat or bar, in slots. */
type Timed = { readonly local: number; readonly strength: number }

type NoteValue = {
  /** The written value's length in score ticks (quarter = 960). */
  readonly ticks: number
  readonly duration: 1 | 2 | 4 | 8 | 16
  readonly dotted: boolean
  /** alphaTex `tu` numerator; the default denominator applies (3 -> 2, 5 and 6 -> 4). */
  readonly tuplet?: number
}

/** Standard note values, longest first, with the alignment rule pieces() uses. */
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

/** The note a beat grid writes for each of its units. */
const SUBDIVISION_VALUES: Readonly<Record<BeatSubdivision, NoteValue>> = {
  3: { ticks: 320, duration: 8, dotted: false, tuplet: 3 },
  4: { ticks: 240, duration: 16, dotted: false },
  5: { ticks: 192, duration: 16, dotted: false, tuplet: 5 },
  6: { ticks: 160, duration: 16, dotted: false, tuplet: 6 },
}

/**
 * The note value that writes `p` even pulses over a bar of `ticks` ticks: the
 * standard undotted value whose `tu p` units fill the bar. Undefined when no
 * value does — then the pulses are the meter's own beats (three over 3/4, five
 * over 5/4, the dotted beats of a compound meter) or no value fits, and the
 * bar reads on the 16th grid.
 */
function pulseValue(ticks: number, p: 3 | 5): NoteValue | undefined {
  const unit = ticks / p
  const nominal = p === 3 ? (unit * 3) / 2 : (unit * 5) / 4
  const value = VALUES.find((v) => !v.dotted && v.ticks === nominal)
  return value === undefined ? undefined : { ticks: unit, duration: value.duration, dotted: false, tuplet: p }
}

/**
 * The rhythm of a take whose notes started `notesMs` (or `TakeNote.atMs`)
 * after the first beat after the count-in was scheduled to sound (the click
 * engine's Note events). Its delay is the notes' common offset from the grid
 * (their circular mean when they sit on a 16th grid, else the expected delay,
 * then refined by their grid), placed nearest the expected delay.
 * Sounds during the count-in are not notes.
 */
export function readTake(
  notesInput: ReadonlyArray<number | TakeNote>,
  { bpm, meters, expectedDelayMs, shift }: TakeOptions,
): TakeReading {
  const slotMs = 60_000 / bpm / SLOTS_PER_QUARTER
  const notes = notesInput.map((n) =>
    typeof n === "number" ? { atMs: n, strength: 1 } : { atMs: n.atMs, strength: n.strength ?? 1 },
  )
  // Positions in slots from the first beat, before the delay is taken off.
  const played = notes.map((n) => ({ pos: n.atMs / slotMs, strength: n.strength })).filter((n) => n.pos > -0.5)

  // When phases concentrate on one 16th-slot phase, align that phase to the
  // expected slot. Tuplets spread phases evenly around the slot circle, so
  // their circular mean says nothing and the expected delay stands.
  let delay = expectedDelayMs / slotMs
  if (played.length > 0) {
    let x = 0
    let y = 0
    for (const note of played) {
      const angle = 2 * Math.PI * note.pos
      x += Math.cos(angle)
      y += Math.sin(angle)
    }
    const resultant = Math.hypot(x, y) / played.length
    if (resultant >= 0.25) {
      const phase = Math.atan2(y, x) / (2 * Math.PI)
      delay = phase + Math.round(delay - phase)
    }
  }

  // Onsets closer than half a slot are one event, kept at the first: the
  // strings of a strum, which no grid can hold apart.
  let events: Array<Sounded> = []
  for (const note of played) {
    const pos = note.pos - delay
    const last = events.at(-1)
    if (last !== undefined && pos - last.pos < 0.5) {
      events[events.length - 1] = { pos: last.pos, strength: Math.max(last.strength, note.strength) }
    } else events.push({ pos, strength: note.strength })
  }

  // The bars, over every place the delay's search and refinement, the grid
  // snapping and the shift can put a note (a little over a bar's reach).
  const positions = events.map((e) => e.pos)
  const bars = barsOver(
    meters,
    Math.min(0, ...positions) + Math.min(0, shift) - 4,
    Math.max(0, ...positions) + Math.max(0, shift) + 4,
  )

  // The expected or slot-rounded delay can sit a fraction of a slot off the
  // real grid (a tuplet's notes fill the slot circle). Search a small offset
  // around it for the alignment with the most grid evidence, weighted by how
  // close each onset lands to its point, and prefer the smaller offset on ties.
  const step = DELAY_SEARCH / DELAY_STEPS
  let bestDelta = 0
  let bestTotal = gridEvidenceAt(events, 0, bars)
  for (let i = -DELAY_STEPS; i <= DELAY_STEPS; i++) {
    const delta = i * step
    if (delta === 0) continue
    const total = gridEvidenceAt(events, delta, bars)
    if (total > bestTotal + 1e-9 || (Math.abs(total - bestTotal) <= 1e-9 && Math.abs(delta) < Math.abs(bestDelta))) {
      bestTotal = total
      bestDelta = delta
    }
  }
  if (bestDelta !== 0) {
    delay += bestDelta
    events = events.map((e) => ({ ...e, pos: e.pos - bestDelta }))
  }

  // Choose the grids, refine the delay by the median distance from the
  // chosen grids, then choose again with the corrected delay.
  let selection = selectGrids(events, bars)
  const residual = events.map((e) => e.pos - snapPosition(selection, bars, e.pos))
  const correction = median(residual)
  if (Math.abs(correction) > 1e-9) {
    delay += correction
    events = events.map((e) => ({ ...e, pos: e.pos - correction }))
    selection = selectGrids(events, bars)
  }

  const staff = writeSlashStaff(selection, bars, events, shift)
  return {
    tex: staff.tex,
    delayMs: delay * slotMs,
    driftingBars: driftingBars(staff.snaps, bars, staff.firstBar),
    unsureBeats: selection.flags
      .map((f) => {
        const bar = barIndexOf(bars, f.beat * SLOTS_PER_QUARTER)
        return {
          bar: bar - staff.firstBar,
          beat: f.beat - barFirstBeat(bars[bar]!),
          subdivision: selection.grids.get(f.beat) ?? 4,
        }
      })
      .filter((f) => f.bar >= 0)
      .sort((a, b) => a.bar - b.bar || a.beat - b.beat),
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

/** The first quarter-note beat that starts inside the bar. */
const barFirstBeat = (bar: Bar): number => Math.ceil(bar.start / SLOTS_PER_QUARTER)

/** Whether a bar line cuts the beat: a tuplet value cannot cross one, so such a beat stays on the 16th grid. */
const beatIsCut = (bars: ReadonlyArray<Bar>, beat: number): boolean =>
  barIndexOf(bars, beat * SLOTS_PER_QUARTER) !==
  barIndexOf(bars, (beat + 1) * SLOTS_PER_QUARTER - 1e-9)

/** Quarter-note beat of a position in slots; a little before the first beat belongs to beat 0. */
function beatIndexOf(pos: number): number {
  return pos < 0 && pos > -SLOTS_PER_QUARTER / 2 ? 0 : Math.floor(pos / SLOTS_PER_QUARTER)
}

/** The grids chosen for a reading: a bar's pulses where they won, each beat's grid, and the unsure beats. */
type Selection = {
  /** Bars (by index in `bars`) whose onsets read as 3 or 5 even pulses. */
  readonly choices: ReadonlyMap<number, { readonly pulses: 3 | 5 }>
  /** Chosen grid per quarter-note beat; a beat left out reads 16ths. */
  readonly grids: ReadonlyMap<number, BeatSubdivision>
  /** Beats whose choice was unsure, by absolute quarter-note beat. */
  readonly flags: ReadonlyArray<{ readonly beat: number }>
}

/** Evidence for the best grid at a candidate delay offset, from beats and bars with at least three onsets. */
function gridEvidenceAt(events: ReadonlyArray<Sounded>, delta: number, bars: ReadonlyArray<Bar>): number {
  const beats = new Map<number, Array<Timed>>()
  const barTimed = new Map<number, Array<Timed>>()
  for (const e of events) {
    const pos = e.pos - delta
    const beat = beatIndexOf(pos)
    const timed = beats.get(beat) ?? []
    timed.push({ local: pos - beat * SLOTS_PER_QUARTER, strength: e.strength })
    beats.set(beat, timed)
    const bar = barIndexOf(bars, pos)
    const inBar = barTimed.get(bar) ?? []
    inBar.push({ local: pos - bars[bar]!.start, strength: e.strength })
    barTimed.set(bar, inBar)
  }
  let total = 0
  for (const timed of beats.values()) {
    if (timed.length < 3) continue
    let best = 0
    for (const sub of [4, 3, 5, 6] as const) {
      const stats = gridStats(timed, sub, true)
      if (stats.hits >= MIN_HITS) best = Math.max(best, stats.score)
    }
    total += best
  }
  for (const [barIndex, timed] of barTimed) {
    if (timed.length < 3) continue
    const length = bars[barIndex]!.length
    let best = 0
    for (const p of [3, 5] as const) {
      if (pulseValue(length * SLOT_TICKS, p) === undefined || !pulseFits(timed, length, p)) continue
      const stats = pulseStats(timed, length, p, true)
      if (stats.hits >= MIN_HITS) best = Math.max(best, stats.score)
    }
    total += best
  }
  return total
}

/** The grid points of a beat's `sub` grid, in slots within the beat. */
function gridPoints(sub: BeatSubdivision): ReadonlyArray<number> {
  const points: Array<number> = []
  for (let k = 1; k < sub; k++) {
    const p = (k * SLOTS_PER_QUARTER) / sub
    // A sextuplet shares its middle point with the 16th grid; leave it out
    // so sixteenths do not read as sextuplet evidence.
    if (sub === 6 && Math.abs(p - SLOTS_PER_QUARTER / 2) < 1e-9) continue
    points.push(p)
  }
  return points
}

type GridStats = {
  readonly sub: BeatSubdivision
  readonly score: number
  readonly hits: number
  readonly points: number
}

/** The strongest onset within the match window of the point `p`, in slots. */
function pointStrength(events: ReadonlyArray<Timed>, p: number, weighted: boolean): number {
  let best = 0
  for (const e of events) {
    const distance = Math.abs(e.local - p)
    if (distance > MATCH_WINDOW) continue
    best = Math.max(best, weighted ? e.strength * (1 - distance / MATCH_WINDOW) : e.strength)
  }
  return best
}

function gridStats(events: ReadonlyArray<Timed>, sub: BeatSubdivision, weighted: boolean): GridStats {
  const points = gridPoints(sub)
  if (events.length === 0) return { sub, score: 0, hits: 0, points: points.length }
  const typical = median(events.map((e) => e.strength)) || 1
  let sum = 0
  let hits = 0
  for (const p of points) {
    const strength = pointStrength(events, p, weighted)
    if (strength > 0) hits++
    sum += strength
  }
  return { sub, score: sum / typical, hits, points: points.length }
}

function selectGrids(events: ReadonlyArray<Sounded>, bars: ReadonlyArray<Bar>): Selection {
  const byBeat = new Map<number, Array<Timed>>()
  const byBar = new Map<number, Array<Timed>>()
  for (const e of events) {
    const beat = beatIndexOf(e.pos)
    const timed = byBeat.get(beat) ?? []
    timed.push({ local: e.pos - beat * SLOTS_PER_QUARTER, strength: e.strength })
    byBeat.set(beat, timed)
    const bar = barIndexOf(bars, e.pos)
    const inBar = byBar.get(bar) ?? []
    inBar.push({ local: e.pos - bars[bar]!.start, strength: e.strength })
    byBar.set(bar, inBar)
  }
  const choices = new Map<number, { readonly pulses: 3 | 5 }>()
  for (const [barIndex, timed] of byBar) {
    const choice = tryBarPulses(bars[barIndex]!, timed)
    if (choice !== undefined) choices.set(barIndex, choice)
  }
  const grids = new Map<number, BeatSubdivision>()
  const flags: Array<{ beat: number }> = []
  for (const beat of [...byBeat.keys()].sort((a, b) => a - b)) {
    // A bar of even pulses snaps its own way, and a beat a bar line cuts has
    // no tuplet that can cross the line: both keep the 16th grid.
    if (choices.has(barIndexOf(bars, beat * SLOTS_PER_QUARTER)) || beatIsCut(bars, beat)) continue
    const beatEvents = byBeat.get(beat)!
    const stats = ([4, 3, 5, 6] as const).map((sub) => gridStats(beatEvents, sub, false))
    const def = stats.find((s) => s.sub === 4)!
    const order: Record<BeatSubdivision, number> = { 3: 0, 4: 1, 5: 3, 6: 2 }
    const nonDefault = stats
      .filter((s) => s.sub !== 4)
      .sort((a, b) => b.score - a.score || a.points - b.points || order[a.sub] - order[b.sub])
    let best = nonDefault[0]!
    const viable = (s: GridStats) => s.hits >= MIN_HITS && s.score >= MIN_SCORE && s.score >= MIN_RATIO * def.score
    // A sextuplet also hits the triplet's points; it wins over a triplet
    // only when its own outer points (1/6 and 5/6) sound too.
    if (best.sub === 6) {
      const three = stats.find((s) => s.sub === 3)!
      if (three.hits >= MIN_HITS) {
        const outer = [SLOTS_PER_QUARTER / 6, (5 * SLOTS_PER_QUARTER) / 6]
        const extraHits = outer.filter((p) => pointStrength(beatEvents, p, false) > 0).length
        if (extraHits < 2) best = three
      }
    }
    let chosen: BeatSubdivision = 4
    let flag = false
    if (best.sub !== 4 && viable(best)) {
      chosen = best.sub
      flag = best.hits / best.points < SURE_COVERAGE
    } else {
      flag = stats.some((s) => s.sub !== 4 && s.hits > 0)
    }
    grids.set(beat, chosen)
    if (flag) flags.push({ beat })
  }
  return { choices, grids, flags }
}

/** A bar of 5 or 3 even pulses, when every onset in it fits and its points clearly win. */
function tryBarPulses(bar: Bar, barEvents: ReadonlyArray<Timed>): { readonly pulses: 3 | 5 } | undefined {
  const base = pulseStats(barEvents, bar.length, 4, false)
  const candidates: Array<{ p: 3 | 5; score: number; hits: number }> = []
  for (const p of [3, 5] as const) {
    if (pulseValue(bar.length * SLOT_TICKS, p) === undefined) continue
    if (!pulseFits(barEvents, bar.length, p)) continue
    const stats = pulseStats(barEvents, bar.length, p, false)
    const other = pulseStats(barEvents, bar.length, p === 3 ? 5 : 3, false)
    if (
      stats.hits >= MIN_HITS &&
      stats.score >= MIN_SCORE &&
      stats.score >= MIN_RATIO * Math.max(base.score, other.score)
    )
      candidates.push({ p, ...stats })
  }
  candidates.sort((a, b) => b.score - a.score)
  return candidates[0] === undefined ? undefined : { pulses: candidates[0].p }
}

/** Whether every onset lies near one of `p` even pulses over the bar's `length` slots. */
function pulseFits(events: ReadonlyArray<Timed>, length: number, p: number): boolean {
  const step = length / p
  return events.every((e) => Math.abs(e.local - Math.round(e.local / step) * step) <= MATCH_WINDOW)
}

/** The weighted evidence a bar's `p` pulse points score, over `length` slots. */
function pulseStats(
  events: ReadonlyArray<Timed>,
  length: number,
  p: number,
  weighted: boolean,
): { score: number; hits: number } {
  if (events.length === 0) return { score: 0, hits: 0 }
  const typical = median(events.map((e) => e.strength)) || 1
  let sum = 0
  let hits = 0
  const step = length / p
  for (let k = 1; k < p; k++) {
    const strength = pointStrength(events, k * step, weighted)
    if (strength > 0) hits++
    sum += strength
  }
  return { score: sum / typical, hits }
}

/** The grid position `pos` snaps to, in slots. */
function snapPosition(selection: Selection, bars: ReadonlyArray<Bar>, pos: number): number {
  const barIndex = barIndexOf(bars, pos)
  const choice = selection.choices.get(barIndex)
  if (choice !== undefined) {
    const bar = bars[barIndex]!
    const step = bar.length / choice.pulses
    return bar.start + Math.round((pos - bar.start) / step) * step
  }
  const beat = beatIndexOf(pos)
  const sub = selection.grids.get(beat) ?? 4
  const at = beat * SLOTS_PER_QUARTER
  return at + (Math.round(((pos - at) * sub) / SLOTS_PER_QUARTER) * SLOTS_PER_QUARTER) / sub
}

type Snap = { readonly tick: number; readonly residualSlots: number }

/**
 * alphaTex for notes snapped to the chosen grids (sorted, from the first beat
 * after the count-in). Bars before the first note are left out, each led by
 * its time signature when the meter changes. Each note lasts until the next
 * one, or to the end of its bar for the last.
 */
function writeSlashStaff(
  selection: Selection,
  bars: ReadonlyArray<Bar>,
  events: ReadonlyArray<Sounded>,
  shift: number,
): { readonly tex: string | null; readonly firstBar: number; readonly snaps: ReadonlyArray<Snap> } {
  if (events.length === 0) return { tex: null, firstBar: 0, snaps: [] }
  const snaps: Array<Snap> = []
  const ticks: Array<number> = []
  for (const e of events) {
    const pos = e.pos + shift
    const at = snapPosition(selection, bars, pos)
    const tick = Math.round(at * SLOT_TICKS)
    snaps.push({ tick, residualSlots: pos - at })
    ticks.push(tick)
  }
  const unique = [...new Set(ticks)].sort((a, b) => a - b)
  const firstBar = barIndexOf(bars, unique[0]! / SLOT_TICKS)
  const lastBar = barIndexOf(bars, unique.at(-1)! / SLOT_TICKS)
  const written = bars.slice(firstBar, lastBar + 1)
  const staff: Array<Array<string>> = Array.from({ length: written.length }, () => [])
  const piecesFrom = function* (from: number, to: number): Generator<NoteValue> {
    let at = from
    while (at < to) {
      const barIndex = barIndexOf(bars, at / SLOT_TICKS)
      const bar = bars[barIndex]!
      const choice = selection.choices.get(barIndex)
      const barStart = bar.start * SLOT_TICKS
      const barEnd = (bar.start + bar.length) * SLOT_TICKS
      if (choice !== undefined) {
        const value = pulseValue(bar.length * SLOT_TICKS, choice.pulses)!
        if (at + value.ticks > Math.min(to, barEnd)) throw new Error("a bar-pulse value crosses a note or bar line")
        yield value
        at += value.ticks
        continue
      }
      const beat = Math.floor(at / BEAT_TICKS)
      const sub = selection.grids.get(beat) ?? 4
      const beatEnd = (beat + 1) * BEAT_TICKS
      if (sub !== 4) {
        const value = SUBDIVISION_VALUES[sub]
        if (at + value.ticks > Math.min(to, beatEnd)) throw new Error("a tuplet value crosses its beat")
        yield value
        at += value.ticks
        continue
      }
      /**
       * A plain value: the longest one the meter's beaming shows, in the
       * group that holds `at` (a longer value only from a group's start to a
       * group's end, twice the undotted length for a dotted one), never
       * crossing a bar line or into a beat whose grid is not 16ths.
       */
      const groupTicks = bar.groups.map((slots) => slots * SLOT_TICKS)
      let groupStart = barStart
      let group = 0
      while (groupStart + groupTicks[group]! <= at) groupStart += groupTicks[group++]!
      const ends = new Set(
        groupTicks.map((_, i) => groupTicks.slice(0, i + 1).reduce((sum, g) => sum + g, barStart)),
      )
      const offset = at - groupStart
      const value = VALUES.find((v) => {
        if (at + v.ticks > to) return false
        const inGroup =
          (offset + v.ticks <= groupTicks[group]! && offset % (v.dotted ? (v.ticks / 3) * 4 : v.ticks) === 0) ||
          (offset === 0 && ends.has(at + v.ticks))
        if (!inGroup) return false
        const lastBeat = Math.floor((at + v.ticks - 1) / BEAT_TICKS)
        for (let b = beat; b <= lastBeat; b++) if ((selection.grids.get(b) ?? 4) !== 4) return false
        return true
      })
      if (value === undefined) throw new Error(`no note value fills ${at}..${to}`)
      yield value
      at += value.ticks
    }
  }
  const writeSegment = (from: number, to: number, note: boolean) => {
    let at = from
    let first = true
    for (const value of piecesFrom(from, to)) {
      const head = note ? (first ? "C4" : "C4{t}") : "r"
      const body = value.tuplet !== undefined ? `{tu ${value.tuplet}}` : value.dotted ? "{d}" : ""
      staff[barIndexOf(bars, at / SLOT_TICKS) - firstBar]!.push(`${head}.${value.duration}${body}`)
      first = false
      at += value.ticks
    }
  }
  const start = unique[0]!
  if (start > written[0]!.start * SLOT_TICKS) writeSegment(written[0]!.start * SLOT_TICKS, start, false)
  const end = (written.at(-1)!.start + written.at(-1)!.length) * SLOT_TICKS
  unique.forEach((tick, i) => writeSegment(tick, unique[i + 1] ?? end, true))
  const signature = (bar: Bar) => `\\ts ${bar.meter.numerator} ${bar.meter.denominator}`
  const tex = staff.map((tokens, i) => {
    const changed = i === 0 || signature(written[i]!) !== signature(written[i - 1]!)
    return [...(changed ? [signature(written[i]!)] : []), ...tokens].join(" ")
  })
  return { tex: `\\staff {slash}\n${tex.join(" | ")}`, firstBar, snaps }
}

/** Bars whose events sit, on average, more than `DRIFT_LIMIT` slots from the slots they snapped to. */
function driftingBars(snaps: ReadonlyArray<Snap>, bars: ReadonlyArray<Bar>, firstBar: number) {
  const byBar = new Map<number, Array<number>>()
  for (const snap of snaps) {
    const bar = barIndexOf(bars, snap.tick / SLOT_TICKS)
    const list = byBar.get(bar) ?? []
    list.push(snap.residualSlots)
    byBar.set(bar, list)
  }
  return [...byBar]
    .map(([bar, offsets]) => ({ bar: bar - firstBar, drift: offsets.reduce((a, b) => a + b, 0) / offsets.length }))
    .filter((b) => Math.abs(b.drift) > DRIFT_LIMIT)
}

/** The middle value; an even count averages the two middle values. */
function median(values: ReadonlyArray<number>): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  if (sorted.length === 0) return 0
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}
