/**
 * The score take report (docs/design/score-practice.md, "Report"): plain,
 * JSON-serializable data an app saves, covering the whole piece, each bar and
 * each rhythm figure, with every played note's time and the take's loudness
 * envelope. The kit stores nothing.
 */
import type { Band } from "../click/timing.ts"
import { summarize } from "../click/timing.ts"
import type { Alignment, AlignedOnset } from "./score-align.ts"
import type { ScoreOnsetOptions } from "./score-onsets.ts"
import type { OnsetPitch } from "./score-pitch.ts"
import { barIndexOf, type RhythmLabel } from "./score-rhythm.ts"

/** The report's shape version, bumped when a field changes meaning or is removed. */
export const SCORE_TAKE_REPORT_VERSION = 1

/** A rhythm figure must occur at least this many times to be listed: one chance occurrence is not a figure to work on. */
export const MIN_FIGURE_COUNT = 2

/** `gradePitch`'s results, one per aligned onset (null where there is no grade); absent, the report reads "timing only". */
export type PitchResults = ReadonlyArray<OnsetPitch | null>

/** What the report records for a whole piece, one bar or one rhythm figure. */
export interface ScoreSummary {
  /** Played written onsets: notes the alignment paired with the score. */
  readonly count: number
  /** Mean placement (offset minus drift) in ms: negative rushes, positive drags. */
  readonly meanMs: number
  /** Standard deviation of placement in ms. */
  readonly spreadMs: number
  /** Share of played notes inside each tolerance window (ok includes tight), from 0 to 1. */
  readonly bands: {
    readonly tight: number
    readonly ok: number
  }
  /** Written onsets left unplayed that may start with an attack. */
  readonly missed: number
  /** Played notes paired with no written onset. */
  readonly extra: number
  /** Written legato onsets left unplayed: "not heard", never missed. */
  readonly notHeard: number
}

/** One bar of the report: its summary and the student's pulse there. */
export interface BarReport extends ScoreSummary {
  /** The master bar's 0-based index. */
  readonly bar: number
  /** Mean drift of the bar's played notes: the student's pulse against the click, in ms. */
  readonly driftMs: number
}

/** One rhythm figure of the report, with the label that names it. */
export interface FigureReport extends ScoreSummary {
  readonly figure: RhythmLabel
}

/** The window a played note fell in: "ok" is outside tight and inside ok; "off" is outside both. */
export type Grade = "tight" | "ok" | "off"

/** One written onset of the run, as it was played. Times are ms on the report's clock. */
export interface OnsetReport {
  /** The master bar of the written notes, counted from 0. */
  readonly bar: number
  /** When the score writes it. */
  readonly atMs: number
  readonly status: AlignedOnset["status"]
  /** The note played for it, or null. */
  readonly playedMs: number | null
  /** The student's own pulse against the click here. */
  readonly driftMs: number
  /** Offset minus drift, what the note is graded by; null when unplayed. */
  readonly placementMs: number | null
  /** Null when unplayed. */
  readonly grade: Grade | null
}

/** The score take report: plain JSON data, versioned, with nothing stored by the kit. */
export interface ScoreTakeReport<Envelope = unknown> {
  readonly version: typeof SCORE_TAKE_REPORT_VERSION
  /** What was played: `scoreOnsets(score, run)` lists the written onsets `onsets` reports, in the same order. */
  readonly run: ScoreOnsetOptions
  readonly onsets: ReadonlyArray<OnsetReport>
  /** Pitch results, one for each of `onsets`, or "timing only" when the take has none (as before pitch existed). */
  readonly pitch: "timing only" | PitchResults
  readonly whole: ScoreSummary
  /** One entry per master bar that has written onsets, by bar index. */
  readonly bars: ReadonlyArray<BarReport>
  /** Rhythm figures with at least MIN_FIGURE_COUNT onsets, worst first. */
  readonly figures: ReadonlyArray<FigureReport>
  /** Every played note's time in ms on the report's clock, once each, in time order. */
  readonly notes: ReadonlyArray<number>
  /** The take's loudness envelope, kept as the envelope's owner gave it: plain JSON, about 100 values a second. */
  readonly envelope: Envelope
}

/** The extra facts a report carries besides the alignment, labels and tolerance. */
export interface ScoreTakeReportDetails<Envelope = unknown> {
  readonly envelope: Envelope
  readonly run: ScoreOnsetOptions
  /** Pitch results for the take; omitted (or undefined) leaves the report "timing only". */
  readonly pitch?: PitchResults
}

/**
 * The report of an aligned take. `labels[i]` labels `take.onsets[i]` (the same
 * labels `rhythmLabels` gives the run), and `band` grades each note at its
 * gap. `extra` notes are counted in the bar of the nearest written onset.
 */
export function scoreTakeReport<Envelope>(
  take: Alignment,
  labels: ReadonlyArray<RhythmLabel>,
  band: Band,
  { envelope, run, pitch }: ScoreTakeReportDetails<Envelope>,
): ScoreTakeReport<Envelope> {
  if (labels.length !== take.onsets.length)
    throw new RangeError(`got ${labels.length} labels for ${take.onsets.length} onsets`)

  const entries = take.onsets.map((onset, i) => ({
    onset,
    label: labels[i]!,
    bar: barIndexOf(onset.written),
  }))
  const extraByBar = assignExtras(take, entries)

  const bars = [...Map.groupBy(entries, (entry) => entry.bar)].map(([bar, inBar]) => ({
    bar,
    ...summarizeOnsets(
      inBar.map((entry) => entry.onset),
      extraByBar.get(bar) ?? 0,
      band,
    ),
    driftMs: meanDrift(inBar.map((entry) => entry.onset)),
  }))
  bars.sort((a, b) => a.bar - b.bar)

  const figures = [...Map.groupBy(entries, (entry) => figureKey(entry.label))]
    .filter(([, inFigure]) => inFigure.length >= MIN_FIGURE_COUNT)
    .map(([, inFigure]) => ({
      figure: plainLabel(inFigure[0]!.label),
      ...summarizeOnsets(
        inFigure.map((entry) => entry.onset),
        0,
        band,
      ),
    }))
  figures.sort(worstFirst)

  return {
    version: SCORE_TAKE_REPORT_VERSION,
    run: structuredClone(run),
    onsets: entries.map(({ onset, bar }) => ({
      bar,
      atMs: onset.written.atMs,
      status: onset.status,
      playedMs: onset.playedMs,
      driftMs: onset.driftMs,
      placementMs: onset.placementMs,
      grade: gradeOf(onset, band),
    })),
    pitch: pitch ?? "timing only",
    whole: summarizeOnsets(take.onsets, take.extra.length, band),
    bars,
    figures,
    notes: playedNoteTimes(take),
    envelope,
  }
}

/** The window a played note fell in, as `summarize` counts it. */
function gradeOf({ placementMs, gapMs }: AlignedOnset, band: Band): Grade | null {
  if (placementMs === null) return null
  const { tightMs, okMs } = band(gapMs)
  const error = Math.abs(placementMs)
  return error <= tightMs ? "tight" : error <= okMs ? "ok" : "off"
}

/** The summary of a group of onsets, with the extra notes counted for it. */
function summarizeOnsets(onsets: ReadonlyArray<AlignedOnset>, extra: number, band: Band): ScoreSummary {
  const played = onsets.filter((onset) => onset.status === "played")
  const summary = summarize(
    played.map((onset) => ({ offsetMs: onset.placementMs!, gapMs: onset.gapMs })),
    band,
  )
  let missed = 0
  let notHeard = 0
  for (const onset of onsets) {
    if (onset.status === "missed") missed++
    else if (onset.status === "not heard") notHeard++
  }
  return {
    count: summary.count,
    meanMs: summary.meanMs,
    spreadMs: summary.spreadMs,
    bands: { tight: summary.tight, ok: summary.ok },
    missed,
    extra,
    notHeard,
  }
}

/** The mean drift of a group's played notes, or 0 if it has none. */
function meanDrift(onsets: ReadonlyArray<AlignedOnset>): number {
  const played = onsets.filter((onset) => onset.status === "played")
  return played.length === 0 ? 0 : played.reduce((sum, onset) => sum + onset.driftMs, 0) / played.length
}

/**
 * The written onset nearest `atMs`, the earlier of two as near. An extra note
 * has no written bar of its own: it counts, and is drawn, in this onset's.
 */
export function nearestOnset<T extends { readonly atMs: number }>(
  onsets: ReadonlyArray<T>,
  atMs: number,
): T | undefined {
  let nearest: T | undefined
  for (const onset of onsets)
    if (nearest === undefined || Math.abs(onset.atMs - atMs) < Math.abs(nearest.atMs - atMs)) nearest = onset
  return nearest
}

/** How many extra notes each bar counts, by master bar index. */
function assignExtras(
  take: Alignment,
  entries: ReadonlyArray<{ readonly onset: AlignedOnset; readonly bar: number }>,
): ReadonlyMap<number, number> {
  const onsets = entries.map(({ onset, bar }) => ({ atMs: onset.written.atMs, bar }))
  const counts = new Map<number, number>()
  for (const atMs of take.extra) {
    const bar = nearestOnset(onsets, atMs)?.bar
    if (bar !== undefined) counts.set(bar, (counts.get(bar) ?? 0) + 1)
  }
  return counts
}

/** Every played note's time once, including notes shared by a group of onsets and extra notes, in time order. */
function playedNoteTimes(take: Alignment): ReadonlyArray<number> {
  const times = new Set<number>()
  for (const onset of take.onsets) if (onset.playedMs !== null) times.add(onset.playedMs)
  for (const atMs of take.extra) times.add(atMs)
  return [...times].sort((a, b) => a - b)
}

/** A canonical key for a rhythm figure: its place, tags and cell. */
const figureKey = ({ place, tags, cell }: RhythmLabel): string => JSON.stringify([place, [...tags].sort(), cell])

/** A label as plain data, with no reference into the score or the caller's array. */
const plainLabel = ({ place, tags, cell }: RhythmLabel): RhythmLabel => ({ place, tags: [...tags], cell })

/**
 * The share of a figure's timing evidence in each band: a missed onset is
 * evidence and lies in neither band, while a not-heard legato onset is no
 * evidence either way. Undefined when the figure has no timing evidence.
 */
const evidenceShares = (report: FigureReport) => {
  const evidence = report.count + report.missed
  return evidence === 0
    ? undefined
    : {
        ok: (report.count * report.bands.ok) / evidence,
        tight: (report.count * report.bands.tight) / evidence,
      }
}

/**
 * Worst first: no timing evidence ranks after every figure that has it, then
 * the smaller share in the ok band is worse, then the smaller share in the
 * tight band. Ties keep the order the figures first occur.
 */
function worstFirst(a: FigureReport, b: FigureReport): number {
  const x = evidenceShares(a)
  const y = evidenceShares(b)
  if (x === undefined || y === undefined) return x === undefined ? (y === undefined ? 0 : 1) : -1
  return x.ok - y.ok || x.tight - y.tight
}
