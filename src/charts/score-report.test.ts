import { describe, expect, test } from "bun:test"
import type { Band } from "../click/timing.ts"
import { readPhrase } from "./phrase.ts"
import { alignTake } from "./score-align.ts"
import { scoreOnsets } from "./score-onsets.ts"
import { scoreTakeReport, type ScoreTakeReportDetails } from "./score-report.ts"
import { rhythmLabels } from "./score-rhythm.ts"

/** The onsets and figure labels of every bar of `tex`, at 120 BPM. */
function scoreOf(tex: string) {
  const read = readPhrase(`\\tempo 120 . ${tex}`, null)
  if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
  const score = read.score
  const onsets = scoreOnsets(score, {
    track: 0,
    bars: { first: 0, last: score.masterBars.length - 1 },
    speed: 1,
  })
  return { onsets, labels: rhythmLabels(onsets) }
}

const reportOf = (
  score: ReturnType<typeof scoreOf>,
  playedMs: ReadonlyArray<number>,
  band: Band,
  details: ScoreTakeReportDetails<unknown> = { envelope: [] },
) => scoreTakeReport(alignTake(playedMs, score.onsets), score.labels, band, details)

const band =
  (tightMs: number, okMs: number): Band =>
  () => ({ tightMs, okMs })

describe("scoreTakeReport", () => {
  test("summarises placement into the tight and ok bands for the whole piece", () => {
    const score = scoreOf("0.6.4 0.6.4 0.6.4 0.6.4")
    // Offsets -20, 0, 0, 20 ms: still within their custom 10/25 ms windows only as shown.
    const report = reportOf(score, [-20, 500, 1000, 1520], band(10, 25))

    expect(report.version).toBe(1)
    expect(report.whole).toEqual({
      count: 4,
      meanMs: 0,
      spreadMs: Math.sqrt(200),
      bands: { tight: 0.5, ok: 1 },
      missed: 0,
      extra: 0,
      notHeard: 0,
    })
    expect(report.notes).toEqual([-20, 500, 1000, 1520])
  })

  test("counts missed onsets, extra notes and legato onsets not heard", () => {
    // Onset 1 is a hammer-on; onsets 2 and 4 are played, onset 3 is skipped, and 2500 ms is an extra note.
    const score = scoreOf("3.6{h}.8 5.6.8 0.6.4 0.6.4 0.6.4")
    const report = reportOf(score, [0, 500, 1500, 2500], band(10, 25))

    expect(report.whole).toEqual({
      count: 3,
      meanMs: 0,
      spreadMs: 0,
      bands: { tight: 1, ok: 1 },
      missed: 1,
      extra: 1,
      notHeard: 1,
    })
    expect(report.notes).toEqual([0, 500, 1500, 2500])
  })

  test("lists a note shared by a grace and its beat once", () => {
    const score = scoreOf("0.6.4 3.6{gr}.16 5.6.4 0.6.4 0.6.4")
    const take = alignTake([0, 502, 1000, 1500], score.onsets)
    expect(take.onsets.map((onset) => onset.status)).toEqual(Array(5).fill("played"))

    const report = scoreTakeReport(take, score.labels, band(10, 25), { envelope: [] })
    expect(report.notes).toEqual([0, 502, 1000, 1500])
  })

  test("summarises each bar with its drift, counting an extra note in its nearest bar", () => {
    const score = scoreOf("0.6.4 0.6.4 0.6.4 0.6.4 | 0.6.4 0.6.4 0.6.4 0.6.4")
    // Bar 2 drags 38 ms; 3800 ms is extra, after the last note of bar 2.
    const played = [0, 500, 1000, 1500, 2038, 2538, 3038, 3538, 3800]
    const report = reportOf(score, played, band(10, 25))

    const summary = (extra: number) => ({
      count: 4,
      meanMs: 0,
      spreadMs: 0,
      bands: { tight: 1, ok: 1 },
      missed: 0,
      extra,
      notHeard: 0,
    })
    expect(report.bars).toEqual([
      { bar: 0, ...summary(0), driftMs: 0 },
      { bar: 1, ...summary(1), driftMs: 38 },
    ])
    expect(report.whole.extra).toBe(1)
    expect(report.notes).toEqual(played)
  })

  test("groups onsets into rhythm figures, leaves single occurrences out, and ranks the worst first", () => {
    const score = scoreOf("0.6.8{d} 0.6.16 0.6.8{d} 0.6.16 0.6.4 0.6.4 | 0.6.8{d} 0.6.16 0.6.8{d} 0.6.16 0.6.4 0.6.4")
    // Each short 16th is 30 ms late: outside both custom bands, while every other note stays on time.
    const played = score.onsets.map((onset, i) => onset.atMs + (score.labels[i]!.place === "16th a" ? 30 : 0))
    const report = reportOf(score, played, band(10, 25))

    expect(report.figures).toEqual([
      {
        figure: { place: "16th a", tags: [], cell: "long-short" },
        count: 4,
        meanMs: 30,
        spreadMs: 0,
        bands: { tight: 0, ok: 0 },
        missed: 0,
        extra: 0,
        notHeard: 0,
      },
      {
        figure: { place: "on the beat", tags: [], cell: "short-long" },
        count: 4,
        meanMs: 0,
        spreadMs: 0,
        bands: { tight: 1, ok: 1 },
        missed: 0,
        extra: 0,
        notHeard: 0,
      },
    ])
  })

  test("carries the envelope and pitch results, says timing only without them, and round-trips through JSON", () => {
    const score = scoreOf("0.6.4 0.6.4 0.6.4 0.6.4")
    const played = [0, 500, 1000, 1500]
    const envelope = { rateHz: 100, levels: [-60, -24, -6] }

    const timing = reportOf(score, played, band(10, 25), { envelope })
    expect(timing.pitch).toBe("timing only")
    expect(timing.envelope).toEqual(envelope)
    expect(JSON.parse(JSON.stringify(timing))).toEqual(timing)

    const pitch = { onsets: [{ verdict: "right", cents: 4 }] }
    const pitched = reportOf(score, played, band(10, 25), { envelope, pitch })
    expect(pitched.pitch).toEqual(pitch)
    expect(pitched.envelope).toEqual(envelope)
    expect(JSON.parse(JSON.stringify(pitched))).toEqual(pitched)
  })
})
