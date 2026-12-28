/**
 * The drawings of one bar of a take (docs/design/score-practice.md, "Display").
 * Each tells written from played, and early from late, by shape and place, so
 * none needs colour.
 */
import { ENVELOPE_FLOOR_DB, ENVELOPE_INTERVAL_MS } from "../click/envelope.ts"
import type { TakeBar } from "../charts/take-bars.ts"
import { partProps, type Parts } from "./parts.ts"

export type TakeViewParts = Parts<"lane" | "envelope" | "beat" | "pulse" | "written" | "played" | "mark">

export interface BarViewProps {
  readonly bar: TakeBar
  /** One large bar, with every note's ms. */
  readonly large?: boolean
  readonly parts?: TakeViewParts | undefined
}

/** The time a bar's drawings show: the bar, and a margin for notes played around it. */
function windowOf({ startMs, endMs }: TakeBar) {
  const margin = (endMs - startMs) * 0.06
  const from = startMs - margin
  const to = endMs + margin
  return { from, to, x: (ms: number) => `${(((ms - from) / (to - from)) * 100).toFixed(2)}%` }
}

const beatLines = (bar: TakeBar, x: (ms: number) => string, height: number, parts: TakeViewParts | undefined) =>
  [...bar.beatsMs, bar.endMs].map((ms) => (
    <line
      {...partProps(parts, "beat")}
      key={ms}
      x1={x(ms)}
      x2={x(ms)}
      y1={0}
      y2={height}
      stroke="currentColor"
      strokeOpacity={0.3}
      strokeWidth={ms === bar.startMs || ms === bar.endMs ? 2 : 1}
    />
  ))

const count = (bar: TakeBar, status: TakeBar["onsets"][number]["status"]) =>
  bar.onsets.filter((onset) => onset.status === status).length

/** A bar's drawing in words. */
const barWords = (bar: TakeBar) =>
  [
    `${count(bar, "played")} played`,
    `${count(bar, "missed")} missed`,
    `${count(bar, "not heard")} not heard`,
    `${bar.extras.length} extra`,
  ]
    .filter((part) => !part.startsWith("0 "))
    .join(", ")

/** "+12" or "−8": the sign says late or early. */
const signed = (ms: number) => `${ms < 0 ? "−" : "+"}${Math.round(Math.abs(ms))}`

/** What each view's shapes mean, in words. */
export const LANE_KEY =
  "○ written · ● played (left is early, right is late, in ms) · ✕ missed · + extra · ? legato not heard · ┆ your pulse"
export const ENVELOPE_KEY = "Loudness: dashed above as written, filled below as played"

/** A pulse closer to the click than this would draw its line over the notes. */
const PULSE_DRAWN_MS = 10

/**
 * Written notes hollow above, played notes filled below and joined to them:
 * a join leans left when early and right when late. ✕ is a missed note, ? a
 * legato note not heard, + an extra note, and a dashed line the student's pulse.
 */
export function OnsetLane({ bar, large, parts }: BarViewProps) {
  const height = large ? 150 : 84
  const written = height * 0.24
  const played = height * 0.66
  const { x } = windowOf(bar)
  const driftAt = (ms: number) =>
    bar.onsets.reduce<TakeBar["onsets"][number] | undefined>(
      (best, onset) => (best === undefined || Math.abs(onset.atMs - ms) < Math.abs(best.atMs - ms) ? onset : best),
      undefined,
    )?.driftMs ?? 0
  const mark = (key: string, ms: number, text: string, title: string) => (
    <text
      {...partProps(parts, "mark")}
      key={key}
      x={x(ms)}
      y={played + 5}
      textAnchor="middle"
      fontSize={large ? 18 : 15}
      fontWeight={700}
      fill="currentColor"
    >
      {text}
      <title>{title}</title>
    </text>
  )

  return (
    <svg
      {...partProps(parts, "lane")}
      width="100%"
      height={height}
      role="img"
      aria-label={`Notes of bar ${bar.bar + 1}: ${barWords(bar)}`}
    >
      {beatLines(bar, x, height, parts)}
      {bar.beatsMs
        .filter((ms) => Math.abs(driftAt(ms)) >= PULSE_DRAWN_MS)
        .map((ms) => (
          <line
            {...partProps(parts, "pulse")}
            key={`pulse-${ms}`}
            x1={x(ms + driftAt(ms))}
            x2={x(ms + driftAt(ms))}
            y1={written}
            y2={height}
            stroke="currentColor"
            strokeDasharray="4 3"
          />
        ))}
      {bar.onsets.map((onset, i) => (
        <g key={`${onset.atMs}-${i}`} data-status={onset.status} data-grade={onset.grade ?? undefined}>
          <circle
            {...partProps(parts, "written")}
            cx={x(onset.atMs)}
            cy={written}
            r={4}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
          />
          {onset.playedMs === null ? (
            onset.status === "missed" ? (
              mark("missed", onset.atMs, "✕", "Missed")
            ) : (
              mark("unheard", onset.atMs, "?", "Legato note not heard")
            )
          ) : (
            <>
              <line x1={x(onset.atMs)} y1={written} x2={x(onset.playedMs)} y2={played} stroke="currentColor" />
              <circle {...partProps(parts, "played")} cx={x(onset.playedMs)} cy={played} r={4.5} fill="currentColor" />
              {onset.placementMs !== null && (large || onset.grade !== "tight") && (
                <text x={x(onset.playedMs)} y={height - 3} textAnchor="middle" fontSize={10} fill="currentColor">
                  {signed(onset.placementMs)}
                </text>
              )}
            </>
          )}
        </g>
      ))}
      {/* An extra counted here but played outside the bar is drawn at its edge. */}
      {bar.extras.map((ms) => mark(`extra-${ms}`, Math.min(bar.endMs, Math.max(bar.startMs, ms)), "+", "Extra note"))}
    </svg>
  )
}

/** How fast a written note's drawn loudness dies away, in ms. */
const DECAY_MS = 90

/**
 * The loudness the score asks for (above the axis, dashed outline: a pulse at
 * each written onset) mirrored against the loudness the mic heard (below,
 * filled). `levels` are the take's envelope in dBFS.
 */
export function EnvelopePair({ bar, large, parts, levels }: BarViewProps & { readonly levels: ReadonlyArray<number> }) {
  const height = large ? 140 : 80
  const mid = height / 2
  const { from, to, x } = windowOf(bar)
  const times = Array.from(
    { length: Math.floor((to - from) / ENVELOPE_INTERVAL_MS) + 1 },
    (_, i) => from + i * ENVELOPE_INTERVAL_MS,
  )
  const asWritten = (ms: number) =>
    bar.onsets.reduce(
      (loudest, { atMs }) =>
        // A sample just before an onset still shows its attack.
        ms < atMs - ENVELOPE_INTERVAL_MS ? loudest : Math.max(loudest, Math.exp(-Math.max(0, ms - atMs) / DECAY_MS)),
      0,
    )
  const asPlayed = (ms: number) => {
    const db = levels[Math.round(ms / ENVELOPE_INTERVAL_MS)] ?? ENVELOPE_FLOOR_DB
    return 1 - db / ENVELOPE_FLOOR_DB
  }
  const outline = (level: (ms: number) => number, sign: 1 | -1) =>
    `M0 ${mid}${times
      .map((ms) => {
        const at = (((ms - from) / (to - from)) * 1000).toFixed(1)
        return `L${at} ${(mid - sign * level(ms) * (mid - 4)).toFixed(1)}`
      })
      .join("")}L1000 ${mid}Z`

  return (
    <svg
      {...partProps(parts, "envelope")}
      width="100%"
      height={height}
      role="img"
      aria-label={`Loudness of bar ${bar.bar + 1}, as written above and as played below`}
    >
      {beatLines(bar, x, height, parts)}
      {/* A path takes no percentages, so the outlines have their own drawing, stretched to the width. */}
      <svg width="100%" height={height} viewBox={`0 0 1000 ${height}`} preserveAspectRatio="none">
        <path
          {...partProps(parts, "written")}
          d={outline(asWritten, 1)}
          fill="none"
          stroke="currentColor"
          strokeDasharray="4 2"
          vectorEffect="non-scaling-stroke"
        />
        <path {...partProps(parts, "played")} d={outline(asPlayed, -1)} fill="currentColor" fillOpacity={0.6} />
      </svg>
      <line x1="0" x2="100%" y1={mid} y2={mid} stroke="currentColor" strokeOpacity={0.4} />
    </svg>
  )
}
