import { partProps, type Parts } from "../player/parts.ts"
import { noteName } from "./tuning.ts"
import type { PitchPoint } from "./pitch.ts"

/** A written note to play against: an onset, how long it lasts, and its MIDI pitches. */
export type ExpectedNote = {
  /** Milliseconds after the run's first beat, like `ScoreOnset.atMs`. */
  readonly atMs: number
  /** How long the note sounds; defaults to 100 ms when omitted. */
  readonly durationMs?: number
  /** MIDI pitches that start here; a chord draws one bar per pitch. */
  readonly pitches: ReadonlyArray<number>
}

export type PitchTraceProps = {
  /** The written notes, such as `scoreOnsets` of the run. */
  readonly expected: ReadonlyArray<ExpectedNote>
  /** Live readings, such as `Take.pitch`. */
  readonly readings: ReadonlyArray<Pick<PitchPoint, "atMs" | "midi">>
  /** Measured speaker-to-mic latency to take off each reading; defaults to 0. */
  readonly latencyMs?: number
  /** Drawing height in CSS pixels; it fills its container's width. */
  readonly height?: number
  /** Left edge of the time range, in ms after the run's first beat. */
  readonly fromMs?: number
  /** Right edge of the time range, in ms after the run's first beat. */
  readonly toMs?: number
  parts?: Parts<"root" | "expected" | "trace" | "point" | "label">
}

const WIDTH = 600
const DEFAULT_DURATION_MS = 100
/** A gap longer than this breaks the trace into separate strokes. */
const MAX_GAP_MS = 100

/**
 * The live pitch trace against the written notes: written notes are hollow
 * dashed bars, the live pitch a solid trace, pitches up the page and time to
 * the right. Readings are shifted by `latencyMs` so they line up with the
 * notes on the click's clock. Without a live reading yet, it still draws the
 * expected notes.
 */
export function PitchTrace({ expected, readings, latencyMs = 0, height = 120, fromMs, toMs, parts }: PitchTraceProps) {
  const drawnHeight = Math.max(20, height)
  const placed = readings
    .filter((reading) => Number.isFinite(reading.atMs) && Number.isFinite(reading.midi))
    .map((reading) => ({ atMs: reading.atMs - latencyMs, midi: reading.midi }))
    .sort((a, b) => a.atMs - b.atMs)
  const pitches = [...expected.flatMap((note) => note.pitches), ...placed.map((reading) => reading.midi)].filter(
    Number.isFinite,
  )
  const lowest = pitches.length === 0 ? 48 : Math.min(...pitches)
  const highest = pitches.length === 0 ? 84 : Math.max(...pitches)
  let low = lowest - 0.5
  let high = highest + 0.5
  if (high - low < 1) {
    const middle = (low + high) / 2
    low = middle - 0.5
    high = middle + 0.5
  }
  const ends = [
    1000,
    ...expected.map((note) => note.atMs + (note.durationMs ?? DEFAULT_DURATION_MS)),
    ...placed.map((reading) => reading.atMs),
  ]
  const starts = [0, ...expected.map((note) => note.atMs), ...placed.map((reading) => reading.atMs)]
  const from = fromMs ?? Math.min(...starts)
  const to = Math.max(from + 1, toMs ?? Math.max(...ends))
  const left = 8
  const right = WIDTH - 8
  const top = 8
  const bottom = drawnHeight - 8
  const x = (ms: number) => left + ((ms - from) / (to - from)) * (right - left)
  const y = (midi: number) => bottom - ((midi - low) / (high - low)) * (bottom - top)
  const segments: Array<Array<{ readonly atMs: number; readonly midi: number }>> = []
  for (const reading of placed) {
    const current = segments.at(-1)
    const last = current?.at(-1)
    if (current === undefined || last === undefined || reading.atMs - last.atMs > MAX_GAP_MS) segments.push([reading])
    else current.push(reading)
  }
  const latest = placed.at(-1)
  return (
    <svg
      {...partProps(parts, "root")}
      width="100%"
      height={drawnHeight}
      viewBox={`0 0 ${WIDTH} ${drawnHeight}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`${placed.length} live pitch ${placed.length === 1 ? "reading" : "readings"} against ${expected.length} expected ${expected.length === 1 ? "note" : "notes"}`}
    >
      <text {...partProps(parts, "label")} x="2" y="10" fill="currentColor" fontSize={10}>
        {noteName(high)}
      </text>
      <text {...partProps(parts, "label")} x="2" y={drawnHeight - 2} fill="currentColor" fontSize={10}>
        {noteName(low)}
      </text>
      {expected.flatMap((note, index) =>
        note.pitches.map((midi, pitchIndex) => {
          const at = note.atMs
          const end = at + (note.durationMs ?? DEFAULT_DURATION_MS)
          const x0 = x(at)
          const width = Math.max(2, x(end) - x0)
          return (
            <rect
              {...partProps(parts, "expected")}
              key={`${index}-${pitchIndex}`}
              x={x0}
              y={y(midi) - 4}
              width={width}
              height={8}
              rx={2}
              fill="none"
              stroke="currentColor"
              strokeDasharray="4 3"
              data-midi={midi}
              data-at-ms={at.toFixed(2)}
            >
              <title>{`${noteName(midi)} at ${Math.round(at)} ms`}</title>
            </rect>
          )
        }),
      )}
      {segments.map((segment, index) => (
        <path
          {...partProps(parts, "trace")}
          key={index}
          d={segment
            .map((reading, i) => `${i === 0 ? "M" : "L"}${x(reading.atMs).toFixed(2)} ${y(reading.midi).toFixed(2)}`)
            .join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          data-points={segment.length}
        />
      ))}
      {latest !== undefined && (
        <circle
          {...partProps(parts, "point")}
          cx={x(latest.atMs)}
          cy={y(latest.midi)}
          r={3}
          fill="currentColor"
          data-midi={latest.midi.toFixed(2)}
          data-at-ms={latest.atMs.toFixed(2)}
        />
      )}
    </svg>
  )
}
