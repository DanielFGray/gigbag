/**
 * What each synthetic take's report must show (test/fixtures/takes): the
 * intended errors of scripts/take-fixtures/takes.ts, checked on the report.
 * The builder runs these before saving a report, and
 * src/charts/take-fixtures.test.ts runs them on the committed ones.
 */
import { DRIFT_WORTH_MS } from "../../src/charts/take-bars.ts"
import { SCORE_TAKE_REPORT_VERSION, type ScoreTakeReport } from "../../src/charts/score-report.ts"
import type { Envelope } from "../../src/click/envelope.ts"
import { isOnBeat, type TakeModel } from "./takes.ts"

/** Room for the pipeline's own jitter around an intended error. */
const JITTER_MS = 15

export const checkReport = (take: TakeModel, report: ScoreTakeReport<Envelope>): ReadonlyArray<string> => {
  const problems: Array<string> = []
  const check = (ok: boolean, failure: string) => void (ok || problems.push(failure))
  check(report.version === SCORE_TAKE_REPORT_VERSION, `version ${report.version}`)
  check(report.envelope.levels.length > 100, `envelope holds ${report.envelope.levels.length} levels`)
  check(report.run.track === 0 && report.run.speed === 1, `run ${JSON.stringify(report.run)}`)

  const onsets = report.onsets
  const played = onsets.filter((onset) => onset.status === "played")
  const missed = onsets.filter((onset) => onset.status === "missed")
  const offset = (onset: (typeof onsets)[number]) => onset.playedMs! - onset.atMs
  const meanOf = (values: ReadonlyArray<number>) => values.reduce((sum, v) => sum + v, 0) / values.length
  check(report.whole.extra === 0, `${report.whole.extra} extra notes`)
  check(played.length + missed.length === onsets.length, "an onset is neither played nor missed")

  const nothingOff = () => check(report.whole.bands.ok === 1, `${report.whole.bands.ok} of notes in the ok band`)
  const tightShare = (least: number) =>
    check(report.whole.bands.tight >= least, `${report.whole.bands.tight} of notes tight, wanted at least ${least}`)
  const pulse = (sign: -1 | 1, ms: number) => {
    for (const bar of report.bars)
      check(
        sign * bar.driftMs >= ms,
        `bar ${bar.bar + 1} pulse ${Math.round(bar.driftMs)} ms, wanted ${sign < 0 ? "rushed" : "dragged"} ${ms} ms`,
      )
  }
  const steadyPulse = () => {
    for (const bar of report.bars)
      check(Math.abs(bar.driftMs) < DRIFT_WORTH_MS, `bar ${bar.bar + 1} pulse ${Math.round(bar.driftMs)} ms moved`)
  }
  const placementsNear = (least: number) => {
    const wide = played.filter((onset) => Math.abs(onset.placementMs!) > least)
    check(
      wide.length / played.length <= 0.1,
      `${wide.length} of ${played.length} placements beyond ${least} ms: ${wide
        .slice(0, 4)
        .map((onset) => Math.round(onset.placementMs!))
        .join(", ")}`,
    )
  }
  const leaned = (sign: -1 | 1, ms: number) => {
    const mean = meanOf(played.map(offset))
    check(
      sign * mean >= ms,
      `notes lean ${Math.round(mean)} ms on average, wanted ${sign < 0 ? "early" : "late"} ${ms} ms`,
    )
    const against = played.filter((onset) => sign * offset(onset) < 0)
    check(against.length === 0, `${against.length} notes lean the wrong way`)
  }

  switch (take.name) {
    case "clean": {
      check(missed.length === 0, `${missed.length} onsets missed`)
      nothingOff()
      tightShare(0.9)
      check(Math.abs(report.whole.meanMs) <= 8, `mean placement ${Math.round(report.whole.meanMs)} ms`)
      steadyPulse()
      placementsNear(JITTER_MS)
      break
    }
    case "rushed":
    case "dragged": {
      const sign = take.name === "rushed" ? -1 : 1
      check(missed.length === 0, `${missed.length} onsets missed`)
      nothingOff()
      tightShare(0.7)
      pulse(sign, 40 - JITTER_MS)
      leaned(sign, 40 - JITTER_MS)
      // The rush is the pulse: placements stay near 0, and the summary stays quiet about them.
      placementsNear(JITTER_MS)
      break
    }
    case "speed-up": {
      check(missed.length === 0, `${missed.length} onsets missed`)
      nothingOff()
      const first = report.onsets.find((onset) => onset.status === "played")!.driftMs
      const last = report.onsets.findLast((onset) => onset.status === "played")!.driftMs
      check(last - first <= -50, `drift moves ${Math.round(last - first)} ms, wanted a fall of 50 ms or more`)
      check(last <= -(60 - JITTER_MS), `last drift ${Math.round(last)} ms, wanted rushed 60 ms or more`)
      for (const [i, bar] of report.bars.slice(1).entries())
        check(bar.driftMs < report.bars[i]!.driftMs, `bar ${bar.bar + 1} pulse does not keep rushing`)
      placementsNear(JITTER_MS)
      break
    }
    case "lost-place": {
      const skipped = onsets.filter((onset) => onset.bar === 2)
      check(
        skipped.length === 8 && skipped.every((onset) => onset.status === "missed"),
        `bar 3 holds ${skipped.filter((onset) => onset.status === "missed").length} of ${skipped.length} missed`,
      )
      check(
        onsets.every((onset) => onset.bar === 2 || onset.status === "played"),
        `${onsets.filter((onset) => onset.bar !== 2 && onset.status !== "played").length} onsets outside bar 3 unplayed`,
      )
      nothingOff()
      steadyPulse()
      placementsNear(JITTER_MS)
      break
    }
    case "offbeats-early":
    case "offbeats-late": {
      const sign = take.name === "offbeats-early" ? -1 : 1
      check(missed.length === 0, `${missed.length} onsets missed`)
      const onBeat = played.filter((onset) => isOnBeat(onset.atMs))
      const offBeat = played.filter((onset) => !isOnBeat(onset.atMs))
      check(onBeat.length === 16 && offBeat.length === 16, `${onBeat.length} on-beat, ${offBeat.length} off-beat`)
      check(
        onBeat.every((onset) => Math.abs(offset(onset)) <= JITTER_MS),
        `${onBeat.filter((onset) => Math.abs(offset(onset)) > JITTER_MS).length} on-beat notes moved`,
      )
      check(
        offBeat.every((onset) => sign * onset.placementMs! >= 40 - JITTER_MS),
        `${offBeat.filter((onset) => sign * onset.placementMs! < 40 - JITTER_MS).length} offbeats short of 40 ms`,
      )
      check(
        offBeat.every((onset) => onset.grade === "off"),
        `${offBeat.filter((onset) => onset.grade !== "off").length} offbeats not off`,
      )
      steadyPulse()
      break
    }
    case "strummed-chords": {
      check(missed.length === 0, `${missed.length} onsets missed`)
      check(onsets.length === 8, `${onsets.length} onsets, wanted 8 strums`)
      nothingOff()
      pulse(1, 30 - JITTER_MS)
      leaned(1, 30 - JITTER_MS)
      placementsNear(JITTER_MS)
      break
    }
    default:
      problems.push(`no checks for ${take.name}`)
  }
  return problems
}
