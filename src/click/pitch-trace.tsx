import { partProps, type Parts } from "../player/parts.ts"
import { type LivePitch, usePitchReadings } from "./live-pitch.ts"
import type { PitchPoint } from "./pitch.ts"
import { noteName } from "./tuning.ts"

/** A written note to play against, such as `ScoreOnset`. Times count from the run's first beat. */
export type ExpectedNote = {
  readonly atMs: number
  readonly durationMs: number
  /** MIDI pitches that start here; a chord draws one bar per pitch. */
  readonly pitches: ReadonlyArray<number>
}

export type PitchTraceProps = {
  /** The written notes, such as `scoreOnsets` of the run. */
  readonly expected: ReadonlyArray<ExpectedNote>
  /** The hook's `pitch`. The trace reads it itself, so a reading renders only the parts that show it. */
  readonly pitch: LivePitch
  /**
   * The time shown, in ms after the run's first beat. The app moves it with the take, such as a page of bars at a
   * time from `Take.beat`, so the notes to come also show through a rest. Only what lies inside is drawn.
   */
  readonly fromMs: number
  readonly toMs: number
  /** `Take.latencyMs`, taken off each reading; 0 until it is measured. */
  readonly latencyMs: number | null
  /** The drawing's height in CSS pixels; it fills its container's width. */
  readonly height?: number
  parts?: Parts<"root" | "expected" | "trace" | "point" | "label">
}

/**
 * The live pitch against the written notes: written notes are hollow dashed
 * bars, the live pitch a solid trace, higher pitches further up and time to the
 * right. The pitches in view set the vertical range.
 */
export function PitchTrace({ expected, pitch, fromMs, toMs, latencyMs, height = 120, parts }: PitchTraceProps) {
  const notes = expected.filter((note) => note.atMs < toMs && note.atMs + note.durationMs > fromMs)
  const readings = usePitchReadings(pitch)
    .map(({ atMs, midi }) => ({ atMs: atMs - (latencyMs ?? 0), midi }))
    .filter(({ atMs }) => atMs >= fromMs && atMs <= toMs)
  const latest = readings.at(-1)

  const pitches = [...notes.flatMap((note) => note.pitches), ...readings.map(({ midi }) => midi)]
  const lowest = pitches.length === 0 ? EMPTY_RANGE.lowest : Math.min(...pitches)
  const highest = pitches.length === 0 ? EMPTY_RANGE.highest : Math.max(...pitches)
  // At least two semitones, so that one held note draws its wobble and not a full-height wave.
  const low = Math.min(lowest, (lowest + highest) / 2 - 1)
  const high = Math.max(highest, (lowest + highest) / 2 + 1)
  const x = (ms: number) => ((ms - fromMs) / (toMs - fromMs)) * 100
  const y = (midi: number) => PAD + ((high - midi) / (high - low)) * (height - 2 * PAD)

  return (
    <svg
      {...partProps(parts, "root")}
      width="100%"
      height={height}
      role="img"
      aria-label={`Live pitch against ${notes.length} written ${notes.length === 1 ? "note" : "notes"}`}
    >
      <text {...partProps(parts, "label")} x="0" y={PAD + 4} fill="currentColor" fontSize={11}>
        {noteName(highest)}
      </text>
      {Math.round(lowest) !== Math.round(highest) && (
        <text {...partProps(parts, "label")} x="0" y={height - PAD + 4} fill="currentColor" fontSize={11}>
          {noteName(lowest)}
        </text>
      )}
      {notes.flatMap((note) =>
        note.pitches.map((midi) => (
          <rect
            {...partProps(parts, "expected")}
            key={`${note.atMs}-${midi}`}
            x={`${x(note.atMs).toFixed(3)}%`}
            y={y(midi) - 4}
            width={`${(x(note.atMs + note.durationMs) - x(note.atMs)).toFixed(3)}%`}
            height={8}
            rx={2}
            fill="none"
            stroke="currentColor"
            strokeDasharray="4 3"
            data-midi={midi}
          >
            <title>{noteName(midi)}</title>
          </rect>
        )),
      )}
      {/* A path takes no percentages, so the trace has its own drawing, stretched to the width. */}
      <svg width="100%" height={height} viewBox={`0 0 100 ${height}`} preserveAspectRatio="none">
        {strokesOf(readings).map((stroke) => (
          <path
            {...partProps(parts, "trace")}
            key={stroke[0]!.atMs}
            d={`M${stroke.map(({ atMs, midi }) => `${x(atMs).toFixed(3)} ${y(midi).toFixed(2)}`).join("L")}`}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            data-points={stroke.length}
          />
        ))}
      </svg>
      {latest !== undefined && (
        <circle
          {...partProps(parts, "point")}
          cx={`${x(latest.atMs).toFixed(3)}%`}
          cy={y(latest.midi)}
          r={3}
          fill="currentColor"
          data-midi={latest.midi.toFixed(2)}
        />
      )}
    </svg>
  )
}

type Placed = Pick<PitchPoint, "atMs" | "midi">

/** The readings in unbroken strokes: a silence longer than MAX_GAP_MS lifts the pen. */
const strokesOf = (readings: ReadonlyArray<Placed>): ReadonlyArray<ReadonlyArray<Placed>> => {
  const strokes: Array<Array<Placed>> = []
  let last = -Infinity
  for (const reading of readings) {
    if (reading.atMs - last > MAX_GAP_MS) strokes.push([])
    strokes.at(-1)!.push(reading)
    last = reading.atMs
  }
  return strokes
}

const MAX_GAP_MS = 100
/** Space above and below the drawing's range, for its labels and the bars' height. */
const PAD = 10
/** E2 to E5, shown while nothing is in view. */
const EMPTY_RANGE = { lowest: 40, highest: 76 }
