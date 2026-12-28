import { describe, expect, test } from "bun:test"
import type { Band } from "../click/timing.ts"
import { readPhrase } from "./phrase.ts"
import { alignTake } from "./score-align.ts"
import { scoreOnsets } from "./score-onsets.ts"
import { gradePitch } from "./score-pitch.ts"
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

const RUN = { track: 0, speed: 1 }

const reportOf = (
  score: ReturnType<typeof scoreOf>,
  playedMs: ReadonlyArray<number>,
  band: Band,
  details: ScoreTakeReportDetails<unknown> = { envelope: [], run: RUN },
) => scoreTakeReport(alignTake(playedMs, score.onsets), score.labels, band, details)

const band =
  (tightMs: number, okMs: number): Band =>
  () => ({ tightMs, okMs })

describe("scoreTakeReport", () => {
  test("summarises placement into the tight and ok bands for the whole piece", () => {
    const score = scoreOf("0.6.4 0.6.4 0.6.4 0.6.4")
    // Offsets -20, 0, 0 and 20 ms against a 10 ms tight and 25 ms ok band.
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

  test("reports each written onset with its note and grade, and the run it was played over", () => {
    const score = scoreOf("0.6.4 0.6.4 0.6.4 0.6.4")
    // 8 ms late is tight, 20 ms late is ok, 30 ms early is off, and the last note is skipped.
    const report = reportOf(score, [8, 520, 970], band(10, 25))

    expect(report.run).toEqual(RUN)
    expect(report.onsets.map(({ bar, atMs, status, playedMs, grade }) => [bar, atMs, status, playedMs, grade])).toEqual(
      [
        [0, 0, "played", 8, "tight"],
        [0, 500, "played", 520, "ok"],
        [0, 1000, "played", 970, "off"],
        [0, 1500, "missed", null, null],
      ],
    )
    for (const onset of report.onsets.slice(0, 3))
      expect(onset.placementMs).toBeCloseTo(onset.playedMs! - onset.atMs - onset.driftMs)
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

    const report = scoreTakeReport(take, score.labels, band(10, 25), { envelope: [], run: RUN })
    expect(report.notes).toEqual([0, 502, 1000, 1500])
  })

  test("summarises each bar with its drift, counting each extra note in its nearest bar", () => {
    const score = scoreOf("0.6.4 0.6.4 0.6.4 0.6.4 | 0.6.4 0.6.4 0.6.4 0.6.4")
    // Bar 2 drags 38 ms; 1250 ms is extra inside bar 1, and 3750 and 3900 ms are extra after the last note of bar 2.
    const played = [0, 500, 1000, 1250, 1500, 2038, 2538, 3038, 3538, 3750, 3900]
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
      { bar: 0, ...summary(1), driftMs: 0 },
      { bar: 1, ...summary(2), driftMs: 38 },
    ])
    expect(report.whole.extra).toBe(3)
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

  test("ranks a figure with only not-heard legato notes after one with timing evidence", () => {
    const score = scoreOf("3.6{h}.8 5.6.8 3.6{h}.8 5.6.8 3.6{h}.8 5.6.8 3.6{h}.8 5.6.8")
    const report = reportOf(score, [0, 500, 1000, 1500], band(10, 25))

    expect(
      report.figures.map(({ figure, count, missed, notHeard }) => ({
        place: figure.place,
        count,
        missed,
        notHeard,
      })),
    ).toEqual([
      { place: "on the beat", count: 3, missed: 0, notHeard: 0 },
      { place: "offbeat 8th", count: 0, missed: 0, notHeard: 3 },
    ])
  })

  test("ranks a mostly missed figure worse than an on-time one outside the tight band", () => {
    const score = scoreOf(`${Array(8).fill("0.6.8").join(" ")} | ${Array(8).fill("0.6.8").join(" ")}`)
    // Beats alternate 14 ms early and late; all offbeats are skipped except the first, played on time.
    const played = score.onsets.flatMap((onset, i) => {
      if (i % 2 === 0) return [onset.atMs + (Math.floor(i / 2) % 2 === 0 ? 14 : -14)]
      return i === 1 ? [onset.atMs] : []
    })
    const report = reportOf(score, played, band(10, 25))

    expect(
      report.figures.map(({ figure, count, missed, bands }) => ({
        place: figure.place,
        count,
        missed,
        tight: bands.tight,
        ok: bands.ok,
      })),
    ).toEqual([
      { place: "offbeat 8th", count: 1, missed: 6, tight: 1, ok: 1 },
      { place: "on the beat", count: 7, missed: 0, tight: 0, ok: 1 },
    ])
  })

  test("breaks a tie in the ok band by the tight band", () => {
    const score = scoreOf(`${Array(8).fill("0.6.8").join(" ")} | ${Array(8).fill("0.6.8").join(" ")}`)
    // Every note plays; beats alternate 14 ms early and late while offbeats are on time.
    const played = score.onsets.map(
      (onset, i) => onset.atMs + (i % 2 === 0 ? (Math.floor(i / 2) % 2 === 0 ? 14 : -14) : 0),
    )
    const report = reportOf(score, played, band(10, 25))

    expect(
      report.figures.map(({ figure, count, missed, bands }) => ({
        place: figure.place,
        count,
        missed,
        tight: bands.tight,
        ok: bands.ok,
      })),
    ).toEqual([
      { place: "on the beat", count: 7, missed: 0, tight: 0, ok: 1 },
      { place: "offbeat 8th", count: 7, missed: 0, tight: 1, ok: 1 },
    ])
  })

  test("carries the envelope and pitch results, says timing only without them, and round-trips through JSON", () => {
    const score = scoreOf("0.6.4 0.6.4 0.6.4 0.6.4")
    const played = [0, 500, 1000, 1500]
    const envelope = { rateHz: 100, levels: [-60, -24, -6] }

    const timing = reportOf(score, played, band(10, 25), { envelope, run: RUN })
    expect(timing.pitch).toBe("timing only")
    expect(timing.envelope).toEqual(envelope)
    expect(JSON.parse(JSON.stringify(timing))).toEqual(timing)

    // One low E heard, at the first onset; the other three notes are never transcribed.
    const pitch = gradePitch(alignTake(played, score.onsets), [
      { atMs: 0, durationMs: 400, pitch: 40, amplitude: 0.8, contourCents: [4, 4, 4] },
    ])
    expect(pitch.map((grade) => grade?.verdict)).toEqual(["right", "wrong", "wrong", "wrong"])
    const pitched = reportOf(score, played, band(10, 25), { envelope, run: RUN, pitch })
    expect(pitched.pitch).toEqual(pitch)
    expect(pitched.envelope).toEqual(envelope)
    expect(JSON.parse(JSON.stringify(pitched))).toEqual(pitched)
  })
})
