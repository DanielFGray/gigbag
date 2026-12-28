/**
 * The student's own pulse against the click: straight-line segments fitted to
 * the offsets of the notes played on a beat (docs/design/score-practice.md,
 * "Timing"). Each segment costs the absolute distances of its points from its
 * line, plus SEGMENT_COST_MS, so a change of pulse is believed only when it
 * saves more than that. Absolute distances, unlike squares, let one wrong note
 * stay wrong instead of bending the line towards it.
 */

/** An on-beat note: its written time and its offset from the click. */
export type BeatOffset = { readonly atMs: number; readonly offsetMs: number }

const SEGMENT_COST_MS = 45
/** A shorter segment could follow a single wrong note: a line through it and a neighbour halves its error. */
const MIN_SEGMENT = 4
/** Bounds the fitting work. A longer steady stretch takes several segments that agree. */
const MAX_SEGMENT = 16

type Line = { readonly cost: number; readonly at: (ms: number) => number }

/**
 * The drift in ms at any written time, fitted to `points` in time order. A
 * segment's line holds until the next segment starts; before the first point
 * and after the last the drift holds their value. No points, no drift.
 *
 * `slipsMs` are the written times, in order, where the student lost their place
 * or stalled. A segment starts at its first point, or at the last slip since the
 * point before it: a student who rejoins off the beat is on the new pulse from there.
 */
export function fitDrift(points: ReadonlyArray<BeatOffset>, slipsMs: ReadonlyArray<number>): (atMs: number) => number {
  const n = points.length
  if (n === 0) return () => 0
  const shortest = Math.min(MIN_SEGMENT, n)
  const best: Array<number> = [0]
  const last: Array<{ readonly from: number; readonly line: Line }> = []
  for (let to = shortest; to <= n; to++) {
    best[to] = Infinity
    for (let from = to - shortest; from >= Math.max(0, to - MAX_SEGMENT); from--) {
      // Undefined where the points before `from` are too few for a segment of their own.
      const before = best[from]
      if (before === undefined) continue
      const line = fitLine(points.slice(from, to))
      const cost = before + SEGMENT_COST_MS + line.cost
      if (cost >= best[to]!) continue
      best[to] = cost
      last[to] = { from, line }
    }
  }
  const segments: Array<{ readonly startMs: number; readonly line: Line }> = []
  for (let to = n; to > 0; to = last[to]!.from) {
    const { from, line } = last[to]!
    const firstMs = points[from]!.atMs
    const afterMs = points[from - 1]?.atMs ?? firstMs
    segments.unshift({ startMs: slipsMs.findLast((ms) => ms > afterMs && ms <= firstMs) ?? firstMs, line })
  }
  return (atMs) => {
    const ms = Math.min(points[n - 1]!.atMs, Math.max(points[0]!.atMs, atMs))
    return segments.findLast((segment) => segment.startMs <= ms)!.line.at(ms)
  }
}

/**
 * The line closest to the points by summed absolute distance: the flat median,
 * unless a sloped line is closer. A closest line passes through two points.
 */
function fitLine(points: ReadonlyArray<BeatOffset>): Line {
  const sorted = points.map((p) => p.offsetMs).sort((a, b) => a - b)
  const median = (sorted[(sorted.length - 1) >> 1]! + sorted[sorted.length >> 1]!) / 2
  const costOf = (at: Line["at"]) => points.reduce((sum, p) => sum + Math.abs(p.offsetMs - at(p.atMs)), 0)
  let line: Line = { cost: costOf(() => median), at: () => median }
  if (points.length < MIN_SEGMENT) return line
  points.forEach((a, i) => {
    for (const b of points.slice(i + 1)) {
      const slope = (b.offsetMs - a.offsetMs) / (b.atMs - a.atMs)
      const at = (ms: number) => a.offsetMs + slope * (ms - a.atMs)
      const cost = costOf(at)
      // The margin keeps a line that is only as close as the flat one from winning on rounding.
      if (cost < line.cost - 1e-6) line = { cost, at }
    }
  })
  return line
}
