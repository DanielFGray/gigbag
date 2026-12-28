/**
 * A take carries no time signature, so its grid counts four beats to a bar:
 * read only takes clicked at four beats to a bar (`beatsPerBar` 4).
 */
export const BEATS_PER_BAR = 4

/**
 * Reading a take's rhythm (docs/adr/0013): the notes of a recording played to
 * the click become a slash staff in alphaTex. Each beat chooses a grid of 4
 * (sixteenths), 3 (triplet eighths), 5 (quintuplet sixteenths) or 6
 * (sextuplet sixteenths) before its notes are snapped; a bar whose onsets all
 * fall on 5 or 3 even pulses gets that tuplet across the bar. The grid is
 * counted from the first beat after the click's count-in.
 */

/** The grids a beat can choose: notes per beat. */
export type BeatSubdivision = 3 | 4 | 5 | 6

type BarPulses = 3 | 4 | 5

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

const BEAT_TICKS = 960
const BAR_TICKS = BEATS_PER_BAR * BEAT_TICKS
/** A bar whose notes sit, on average, this far from their slots (in 16th slots) is flagged. */
const DRIFT_LIMIT = 0.25
/**
 * A grid point takes the strongest onset within this many beats. It is just
 * under the 1/30-beat spacing between a quintuplet's and a sextuplet's nearest
 * points, so one onset cannot score on two grids' close points.
 */
const MATCH_WINDOW = 1 / 32
/** How far a delay is searched, in beats: half a sixteenth slot, the old slot rounding's reach. */
const DELAY_SEARCH = 1 / 8
const DELAY_STEPS = 25
/** Typical-note weights a grid needs before it beat the 16th default and how far it must lead. */
const MIN_SCORE = 1.5
const MIN_HITS = 2
const MIN_RATIO = 1.5
/** Share of a grid's points that must sound before its choice is certain. */
const SURE_COVERAGE = 0.75

export type TakeOptions = {
  readonly bpm: number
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

type Sounded = { readonly pos: number; readonly strength: number }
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

/** The note a bar-pulse grid writes for each of its units. */
const PULSE_VALUES: Readonly<Record<3 | 5, NoteValue>> = {
  3: { ticks: 1280, duration: 2, dotted: false, tuplet: 3 },
  5: { ticks: 768, duration: 4, dotted: false, tuplet: 5 },
}

type BarChoice =
  { readonly pulses: 3 | 5 } | { readonly pulses: 4; readonly subdivisions: ReadonlyArray<BeatSubdivision> }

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
  { bpm, expectedDelayMs, shift }: TakeOptions,
): TakeReading {
  const beatMs = 60_000 / bpm
  const slotMs = beatMs / 4
  const notes = notesInput.map((n) =>
    typeof n === "number" ? { atMs: n, strength: 1 } : { atMs: n.atMs, strength: n.strength ?? 1 },
  )
  // Positions in beats from the first beat, before the delay is taken off.
  const played = notes.map((n) => ({ beat: n.atMs / beatMs, strength: n.strength })).filter((n) => n.beat > -1 / 8)

  // When phases concentrate on one 16th-slot phase, align that phase to the
  // expected slot. Tuplets spread phases evenly around the slot circle, so
  // their circular mean says nothing and the expected delay stands.
  let delayMs = expectedDelayMs
  if (played.length > 0) {
    let x = 0
    let y = 0
    for (const note of played) {
      const angle = 2 * Math.PI * note.beat * 4
      x += Math.cos(angle)
      y += Math.sin(angle)
    }
    const resultant = Math.hypot(x, y) / played.length
    if (resultant >= 0.25) {
      const phase = Math.atan2(y, x) / (2 * Math.PI)
      const target = expectedDelayMs / slotMs
      delayMs = (phase + Math.round(target - phase)) * slotMs
    }
  }

  // Onsets closer than half a 16th slot are one event, kept at the first:
  // the strings of a strum, which no grid can hold apart.
  let events: Array<Sounded> = []
  for (const note of played) {
    const pos = note.beat - delayMs / beatMs
    const last = events.at(-1)
    if (last !== undefined && pos - last.pos < 1 / 8) {
      events[events.length - 1] = { pos: last.pos, strength: Math.max(last.strength, note.strength) }
    } else events.push({ pos, strength: note.strength })
  }

  // The expected or slot-rounded delay can sit a fraction of a slot off the
  // real grid (a tuplet's notes fill the slot circle). Search a small offset
  // around it for the alignment with the most grid evidence, weighted by how
  // close each onset lands to its point, and prefer the smaller offset on ties.
  const step = DELAY_SEARCH / DELAY_STEPS
  let bestDelta = 0
  let bestTotal = gridEvidenceAt(events, 0)
  for (let i = -DELAY_STEPS; i <= DELAY_STEPS; i++) {
    const delta = i * step
    if (delta === 0) continue
    const total = gridEvidenceAt(events, delta)
    if (total > bestTotal + 1e-9 || (Math.abs(total - bestTotal) <= 1e-9 && Math.abs(delta) < Math.abs(bestDelta))) {
      bestTotal = total
      bestDelta = delta
    }
  }
  if (bestDelta !== 0) {
    delayMs += bestDelta * beatMs
    events = events.map((e) => ({ ...e, pos: e.pos - bestDelta }))
  }

  // Choose the grids, refine the delay by the median distance from the
  // chosen grids, then choose again with the corrected delay.
  let selection = selectGrids(events)
  const residual = events.map((e) => e.pos - snapPosition(selection.choices, e.pos))
  const correction = median(residual)
  if (Math.abs(correction) > 1e-9) {
    delayMs += correction * beatMs
    events = events.map((e) => ({ ...e, pos: e.pos - correction }))
    selection = selectGrids(events)
  }

  const staff = writeSlashStaff(selection.choices, events, shift)
  return {
    tex: staff.tex,
    delayMs,
    driftingBars: driftingBars(staff.snaps, staff.firstBar),
    unsureBeats: selection.flags
      .map((f) => {
        const choice = selection.choices.get(f.bar)
        return {
          bar: f.bar - staff.firstBar,
          beat: f.beat,
          subdivision: choice && choice.pulses === 4 ? choice.subdivisions[f.beat]! : (4 as BeatSubdivision),
        }
      })
      .filter((f) => f.bar >= 0)
      .sort((a, b) => a.bar - b.bar || a.beat - b.beat),
  }
}

/** Beat index of a position in beats; a little before the first beat belongs to beat 0. */
function beatIndexOf(pos: number): number {
  return pos < 0 && pos > -0.5 ? 0 : Math.floor(pos)
}

/** Evidence for the best grid at a candidate delay offset, from beats and bars with at least three onsets. */
function gridEvidenceAt(events: ReadonlyArray<Sounded>, delta: number): number {
  const beats = new Map<number, Array<Timed>>()
  const bars = new Map<number, Array<Timed>>()
  for (const e of events) {
    const pos = e.pos - delta
    const beat = beatIndexOf(pos)
    const timed = beats.get(beat) ?? []
    timed.push({ local: pos - beat, strength: e.strength })
    beats.set(beat, timed)
    const bar = Math.floor(beat / BEATS_PER_BAR)
    const inBar = bars.get(bar) ?? []
    inBar.push({ local: pos - bar * BEATS_PER_BAR, strength: e.strength })
    bars.set(bar, inBar)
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
  for (const timed of bars.values()) {
    if (timed.length < 3) continue
    let best = 0
    for (const p of [3, 5] as const) {
      if (!pulseFits(timed, p)) continue
      const stats = pulseStats(timed, p, true)
      if (stats.hits >= MIN_HITS) best = Math.max(best, stats.score)
    }
    total += best
  }
  return total
}

function gridPoints(sub: BeatSubdivision): ReadonlyArray<number> {
  const points: Array<number> = []
  for (let k = 1; k < sub; k++) {
    const p = k / sub
    // A sextuplet shares its middle point with the 16th grid; leave it out
    // so sixteenths do not read as sextuplet evidence.
    if (sub === 6 && Math.abs(p - 0.5) < 1e-9) continue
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

function selectGrids(events: ReadonlyArray<Sounded>): {
  readonly choices: Map<number, BarChoice>
  readonly flags: ReadonlyArray<{ readonly bar: number; readonly beat: number }>
} {
  const byBar = new Map<number, Array<Sounded>>()
  for (const e of events) {
    const bar = Math.floor(beatIndexOf(e.pos) / BEATS_PER_BAR)
    const list = byBar.get(bar) ?? []
    list.push(e)
    byBar.set(bar, list)
  }
  const choices = new Map<number, BarChoice>()
  const flags: Array<{ bar: number; beat: number }> = []
  for (const bar of [...byBar.keys()].sort((a, b) => a - b)) {
    const barEvents = byBar.get(bar)!
    const pulses = tryBarPulses(bar, barEvents)
    if (pulses !== undefined) {
      choices.set(bar, pulses)
      continue
    }
    const subdivisions: Array<BeatSubdivision> = []
    for (let beat = 0; beat < BEATS_PER_BAR; beat++) {
      const beatEvents = barEvents
        .filter((e) => beatIndexOf(e.pos) === bar * BEATS_PER_BAR + beat)
        .map((e) => ({ local: e.pos - (bar * BEATS_PER_BAR + beat), strength: e.strength }))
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
          const extraHits = [1 / 6, 5 / 6].filter((p) => pointStrength(beatEvents, p, false) > 0).length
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
      subdivisions.push(chosen)
      if (flag) flags.push({ bar, beat })
    }
    choices.set(bar, { pulses: 4, subdivisions })
  }
  return { choices, flags }
}

/** A bar of 5 or 3 even pulses, when every onset in it fits and its points clearly win. */
function tryBarPulses(bar: number, barEvents: ReadonlyArray<Sounded>): BarChoice | undefined {
  const locals: Array<Timed> = barEvents.map((e) => ({
    local: e.pos - bar * BEATS_PER_BAR,
    strength: e.strength,
  }))
  const base = pulseStats(locals, 4, false)
  const candidates: Array<{ p: 3 | 5; score: number; hits: number }> = []
  for (const p of [3, 5] as const) {
    if (!pulseFits(locals, p)) continue
    const stats = pulseStats(locals, p, false)
    const other = pulseStats(locals, p === 3 ? 5 : 3, false)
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

/** Whether every onset lies near one of `p` even pulses per bar (`local` is in beats within the bar). */
function pulseFits(events: ReadonlyArray<Timed>, p: BarPulses): boolean {
  const step = BEATS_PER_BAR / p
  return events.every((e) => Math.abs(e.local - Math.round(e.local / step) * step) <= MATCH_WINDOW)
}

/** The weighted evidence a bar's `p` pulse points score (`local` is in beats within the bar). */
function pulseStats(events: ReadonlyArray<Timed>, p: BarPulses, weighted: boolean): { score: number; hits: number } {
  if (events.length === 0) return { score: 0, hits: 0 }
  const typical = median(events.map((e) => e.strength)) || 1
  let sum = 0
  let hits = 0
  const step = BEATS_PER_BAR / p
  for (let k = 1; k < p; k++) {
    const strength = pointStrength(events, k * step, weighted)
    if (strength > 0) hits++
    sum += strength
  }
  return { score: sum / typical, hits }
}

/** The grid position `pos` snaps to, in beats. */
function snapPosition(choices: ReadonlyMap<number, BarChoice>, pos: number): number {
  const beat = beatIndexOf(pos)
  const bar = Math.floor(beat / BEATS_PER_BAR)
  const choice = choices.get(bar)
  if (choice && choice.pulses !== 4) {
    const barStart = bar * BEATS_PER_BAR
    const step = BEATS_PER_BAR / choice.pulses
    return barStart + Math.round((pos - barStart) / step) * step
  }
  const inBar = ((beat % BEATS_PER_BAR) + BEATS_PER_BAR) % BEATS_PER_BAR
  const sub = choice && choice.pulses === 4 ? choice.subdivisions[inBar]! : 4
  return beat + Math.round((pos - beat) * sub) / sub
}

type Snap = { readonly tick: number; readonly residualSlots: number }

/**
 * alphaTex for notes snapped to the chosen grids (sorted, from the first beat
 * after the count-in). Bars before the first note are left out. Each note
 * lasts until the next one, or to the end of its bar for the last.
 */
function writeSlashStaff(
  choices: ReadonlyMap<number, BarChoice>,
  events: ReadonlyArray<Sounded>,
  shift: number,
): { readonly tex: string | null; readonly firstBar: number; readonly snaps: ReadonlyArray<Snap> } {
  if (events.length === 0) return { tex: null, firstBar: 0, snaps: [] }
  const snaps: Array<Snap> = []
  const ticks: Array<number> = []
  for (const e of events) {
    const pos = e.pos + shift / 4
    const at = snapPosition(choices, pos)
    const tick = Math.round(at * BEAT_TICKS)
    snaps.push({ tick, residualSlots: (pos - at) * 4 })
    ticks.push(tick)
  }
  const unique = [...new Set(ticks)].sort((a, b) => a - b)
  const firstBar = Math.floor(unique[0]! / BAR_TICKS)
  const endBar = Math.floor(unique.at(-1)! / BAR_TICKS) + 1
  const end = endBar * BAR_TICKS
  const bars: Array<Array<string>> = Array.from({ length: endBar - firstBar }, () => [])
  const piecesFrom = function* (from: number, to: number): Generator<NoteValue> {
    let at = from
    while (at < to) {
      const absBar = Math.floor(at / BAR_TICKS)
      const choice = choices.get(absBar)
      const inBar = at - absBar * BAR_TICKS
      if (choice && choice.pulses !== 4) {
        const value = PULSE_VALUES[choice.pulses]
        if (at + value.ticks > to) throw new Error("a bar-pulse value crosses a note or bar line")
        yield value
        at += value.ticks
        continue
      }
      const beat = Math.floor(inBar / BEAT_TICKS)
      const sub = choice && choice.pulses === 4 ? choice.subdivisions[beat]! : 4
      if (sub !== 4) {
        const value = SUBDIVISION_VALUES[sub]
        const beatEnd = absBar * BAR_TICKS + (beat + 1) * BEAT_TICKS
        if (at + value.ticks > Math.min(to, beatEnd)) throw new Error("a tuplet value crosses its beat")
        yield value
        at += value.ticks
        continue
      }
      const value = VALUES.find((v) => {
        if (at + v.ticks > to || inBar + v.ticks > BAR_TICKS) return false
        const align = v.dotted ? (v.ticks / 3) * 4 : v.ticks
        if (inBar % align !== 0) return false
        if (choice && choice.pulses === 4) {
          const lastBeat = Math.floor((inBar + v.ticks - 1) / BEAT_TICKS)
          for (let b = beat; b <= lastBeat; b++) if (choice.subdivisions[b] !== 4) return false
        }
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
      bars[Math.floor(at / BAR_TICKS) - firstBar]!.push(`${head}.${value.duration}${body}`)
      first = false
      at += value.ticks
    }
  }
  const start = firstBar * BAR_TICKS
  if (unique[0]! > start) writeSegment(start, unique[0]!, false)
  unique.forEach((tick, i) => writeSegment(tick, unique[i + 1] ?? end, true))
  return {
    tex: `\\staff {slash}\n${bars.map((bar) => bar.join(" ")).join(" | ")}`,
    firstBar,
    snaps,
  }
}

/** Bars whose events sit, on average, more than `DRIFT_LIMIT` slots from the slots they snapped to. */
function driftingBars(snaps: ReadonlyArray<Snap>, firstBar: number) {
  const byBar = new Map<number, Array<number>>()
  for (const snap of snaps) {
    const bar = Math.floor(snap.tick / BAR_TICKS)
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
