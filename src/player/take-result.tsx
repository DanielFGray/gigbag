import { Option } from "effect"
import { memo, useMemo, useState } from "react"
import type { model } from "@coderline/alphatab"
import { type Envelope, envelopeDb } from "../click/envelope.ts"
import { barsLabel } from "../charts/score-bars.ts"
import type { ScoreSummary, ScoreTakeReport } from "../charts/score-report.ts"
import { pulseWords, type TakeBar, takeBars, workOn } from "../charts/take-bars.ts"
import { partProps, type Parts } from "./parts.ts"
import { ENVELOPE_KEY, EnvelopePair, LANE_KEY, OnsetLane, type TakeViewParts } from "./take-views.tsx"

const VIEWS = [
  ["lanes", "Onset lanes"],
  ["envelopes", "Ideal against actual"],
  ["zoom", "Zoomed bar"],
] as const

type View = (typeof VIEWS)[number][0]

/** Where the viewer's last choice of view is kept. */
export const VIEW_KEY = "gigbag.take-view"

export type TakeResultParts = TakeViewParts &
  Parts<"root" | "summary" | "work" | "chip" | "views" | "view" | "key" | "bar" | "pick">

export interface TakeResultProps {
  /** The score the take was played over. */
  readonly score: model.Score
  /** The take's report: from `ScorePractice`, or one the app saved. */
  readonly report: ScoreTakeReport<Envelope>
  /** A "Work on" chip was pressed: loop this master bar. Without it the chips are plain text. */
  readonly onBar?: (bar: number) => void
  readonly parts?: TakeResultParts
}

/**
 * A take's result: a summary line, the bars to work on, and one of three views
 * of the bars. A long take is costly to draw, so it renders again only when a
 * prop changes: keep `onBar` and `parts` the same between renders.
 */
export const TakeResult = memo(function TakeResult({ score, report, onBar, parts }: TakeResultProps) {
  const bars = useMemo(() => takeBars(score, report), [score, report])
  const levels = useMemo(() => envelopeDb(report.envelope), [report])
  const [view, setView] = useState<View>(rememberedView)
  const choose = (next: View) => {
    setView(next)
    // A browser that refuses storage forgets the choice; the view still changes.
    Option.liftThrowable(() => localStorage.setItem(VIEW_KEY, next))()
  }
  const chips = workOn(report)

  return (
    <section {...partProps(parts, "root")} aria-label="Take result">
      <p {...partProps(parts, "summary")}>{summaryLine(report.whole)}</p>
      {chips.length > 0 && (
        <div {...partProps(parts, "work")}>
          Work on:{" "}
          {chips.map(({ bar, why }) => {
            const text = `${barsLabel({ first: bar, last: bar })}: ${why}`
            return onBar === undefined ? (
              <span {...partProps(parts, "chip")} key={bar}>
                {text}
              </span>
            ) : (
              <button
                {...partProps(parts, "chip")}
                key={bar}
                type="button"
                title="Loop this bar"
                onClick={() => onBar(bar)}
              >
                {text}
              </button>
            )
          })}
        </div>
      )}
      <div {...partProps(parts, "views")} role="group" aria-label="View">
        {VIEWS.map(([id, label]) => (
          <button
            {...partProps(parts, "view")}
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => choose(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <p {...partProps(parts, "key")}>
        {view === "lanes" ? LANE_KEY : view === "envelopes" ? ENVELOPE_KEY : `${LANE_KEY}. ${ENVELOPE_KEY}.`}
      </p>
      {view === "zoom" ? (
        <ZoomedBar bars={bars} levels={levels} parts={parts} />
      ) : (
        bars.map((bar, i) => (
          <div {...partProps(parts, "bar")} key={i}>
            <BarTitle bar={bar} />
            {view === "lanes" ? (
              <OnsetLane bar={bar} parts={parts} />
            ) : (
              <EnvelopePair bar={bar} levels={levels} parts={parts} />
            )}
          </div>
        ))
      )}
    </section>
  )
})

function ZoomedBar({
  bars,
  levels,
  parts,
}: {
  bars: ReadonlyArray<TakeBar>
  levels: ReadonlyArray<number>
  parts: TakeResultParts | undefined
}) {
  // The worst bar first: it is the one a player zooms in on.
  const [picked, setPicked] = useState(() =>
    bars.reduce((worst, bar, i) => (troubles(bar) > troubles(bars[worst]!) ? i : worst), 0),
  )
  const bar = bars[picked] ?? bars[0]
  if (bar === undefined) return null
  return (
    <div {...partProps(parts, "bar")}>
      <div role="group" aria-label="Bar">
        {bars.map((each, i) => {
          const found = troubles(each)
          const [sign, words] = found === 0 ? ["✓", "fine"] : found < 3 ? ["!", "some off"] : ["!!", "work on it"]
          return (
            <button
              {...partProps(parts, "pick")}
              key={i}
              type="button"
              aria-pressed={each === bar}
              aria-label={`Bar ${each.bar + 1}, ${words}`}
              title={words}
              onClick={() => setPicked(i)}
            >
              {each.bar + 1} {sign}
            </button>
          )
        })}
      </div>
      <BarTitle bar={bar} />
      <OnsetLane bar={bar} parts={parts} large />
      <EnvelopePair bar={bar} levels={levels} parts={parts} large />
    </div>
  )
}

function BarTitle({ bar }: { bar: TakeBar }) {
  const played = bar.onsets.filter((onset) => onset.playedMs !== null)
  const drift = played.reduce((sum, onset) => sum + onset.driftMs, 0) / Math.max(1, played.length)
  const pulse = pulseWords(drift)
  return <div>{`Bar ${bar.bar + 1}${pulse === undefined ? "" : ` · your ${pulse}`}`}</div>
}

/** The notes of a played bar that want attention. */
const troubles = (bar: TakeBar) =>
  bar.extras.length + bar.onsets.filter((onset) => onset.status === "missed" || onset.grade === "off").length

/** "62% tight, 25% close, 13% off · 1 missed · 1 extra · on average 12 ms late" */
function summaryLine({ count, bands, missed, extra, notHeard, meanMs }: ScoreSummary): string {
  const percent = (share: number) => Math.round(share * 100)
  const mean = Math.round(meanMs)
  return [
    count === 0
      ? "No written note was heard"
      : `${percent(bands.tight)}% tight, ${percent(bands.ok) - percent(bands.tight)}% close, ${100 - percent(bands.ok)}% off`,
    `${missed} missed`,
    `${extra} extra`,
    notHeard > 0 ? `${notHeard} legato not heard` : undefined,
    count === 0
      ? undefined
      : mean === 0
        ? "on your pulse on average"
        : `on average ${Math.abs(mean)} ms ${mean < 0 ? "early" : "late"}`,
  ]
    .filter((part) => part !== undefined)
    .join(" · ")
}

/** The stored view; the first one on a server, on a first visit, or when the browser refuses storage. */
function rememberedView(): View {
  const stored = Option.getOrNull(Option.liftThrowable(() => localStorage.getItem(VIEW_KEY))())
  return VIEWS.find(([id]) => id === stored)?.[0] ?? "lanes"
}
