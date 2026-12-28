/**
 * The student's own pulse against the click: straight-line segments fitted to
 * the offsets of the notes played on a beat (docs/design/score-practice.md,
 * "Timing"). Each segment costs the absolute distances of its points from its
 * line, plus SEGMENT_COST_MS, so a change of pulse is believed only when it
 * saves more than that.
 *
 * One wrong note must stay wrong, so a segment's line is one that a single
 * point cannot move: a median. That sets how few points a segment may hold,
 * and nothing else does: a bar with two notes on its beats can change the
 * pulse as a bar with four can.
 */

/** An on-beat note: its written time and its offset from the click. */
export type BeatOffset = { readonly atMs: number; readonly offsetMs: number }

const SEGMENT_COST_MS = 45
/** A segment of one point would follow a wrong note. Of two points, the median is no closer to them than the line it left. */
const MIN_SEGMENT = 2
/** The fewest points whose median slope one wrong note cannot move: it is in 4 of their 10 pairs. */
const MIN_SLOPED = 5
/**
 * Bounds the fitting work: a longer ramp takes several sloped segments. A flat
 * segment has no limit. With one, a long steady take must split somewhere, and
 * a split that must happen can be put beside a wrong note at no cost.
 */
const MAX_SLOPED = 16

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
    // The offsets of the points from `from` up to `to`, in order of size.
    const sorted: Array<number> = []
    // Their summed distance from their median. An offset that joins adds its distance from the
    // two middle values there were, and nothing when it lies between them.
    let flatCost = 0
    for (let from = to - 1; from >= 0; from--) {
      const offsetMs = points[from]!.offsetMs
      if (sorted.length > 0) {
        const below = sorted[(sorted.length - 1) >> 1]!
        const above = sorted[sorted.length >> 1]!
        flatCost += Math.max(below - offsetMs, offsetMs - above, 0)
      }
      let place = 0
      for (let end = sorted.length; place < end;) {
        const mid = (place + end) >> 1
        if (sorted[mid]! > offsetMs) end = mid
        else place = mid + 1
      }
      sorted.splice(place, 0, offsetMs)
      // Undefined where the points before `from` are too few for a segment of their own.
      const before = best[from]
      if (to - from < shortest || before === undefined) continue
      const level = middle(sorted)
      const flat: Line = { cost: flatCost, at: () => level }
      const line = closer(flat, to - from > MAX_SLOPED ? undefined : slopedLine(points.slice(from, to)))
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
 * The sloped line through the points, if they are enough for one. Its slope is
 * the median of the slopes between every two points, and it lies at the median
 * of what is left (a Theil-Sen line). The line closest of all by summed
 * distance is not used: it tilts to pass through a wrong note at a segment's end.
 */
function slopedLine(points: ReadonlyArray<BeatOffset>): Line | undefined {
  if (points.length < MIN_SLOPED) return undefined
  const slope = median(
    points.flatMap((a, i) => points.slice(i + 1).map((b) => (b.offsetMs - a.offsetMs) / (b.atMs - a.atMs))),
  )
  const base = median(points.map((p) => p.offsetMs - slope * p.atMs))
  const at = (ms: number) => base + slope * ms
  return { cost: points.reduce((sum, p) => sum + Math.abs(p.offsetMs - at(p.atMs)), 0), at }
}

const closer = (flat: Line, sloped: Line | undefined) =>
  sloped !== undefined && sloped.cost < flat.cost ? sloped : flat

const median = (values: ReadonlyArray<number>) => middle(values.toSorted((a, b) => a - b))
const middle = (sorted: ReadonlyArray<number>) => (sorted[(sorted.length - 1) >> 1]! + sorted[sorted.length >> 1]!) / 2
