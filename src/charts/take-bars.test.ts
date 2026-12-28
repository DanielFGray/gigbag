import { describe, expect, test } from "bun:test"
import { scoreOf } from "../../test/score.ts"
import { gradeTake } from "./score-take.ts"
import { takeBars, workOn } from "./take-bars.ts"

const envelope = { rateHz: 100 as const, levels: "" }
const graded = (tex: string, notesMs: ReadonlyArray<number>) => {
  const score = scoreOf(`\\tempo 120 . ${tex}`)
  return { score, report: gradeTake(score, { track: 0, speed: 1 }, { notesMs, latencyMs: 0, envelope }) }
}

describe("takeBars", () => {
  test("a grace note stays with its written bar", () => {
    // The grace sounds before bar 2's line.
    const { score, report } = graded("0.6.1 | 3.6{gr}.16 5.6.2 r.2 | r.1", [0, 2000])

    expect(takeBars(score, report).map((bar) => bar.onsets.map((onset) => onset.atMs))).toEqual([
      [0],
      [1937.5, 2000],
      [],
    ])
  })

  test("an extra note is drawn in the bar the report and the chip count it in: that of the nearest written note", () => {
    // 1500 ms sounds in bar 1, and is nearer bar 2's note than bar 1's.
    const { score, report } = graded("0.6.1 | 0.6.1 | 0.6.1", [0, 1500, 2000, 4000])

    expect(takeBars(score, report).map((bar) => bar.extras)).toEqual([[], [1500], []])
    expect(report.bars.map((bar) => bar.extra)).toEqual([0, 1, 0])
    expect(workOn(report)).toEqual([{ bar: 1, why: "1 extra" }])
  })

  test("each pass of a repeat has its own notes", () => {
    const { score, report } = graded("\\ro \\rc 2 0.6.1", [0])
    expect(takeBars(score, report).map((bar) => bar.onsets.map((onset) => onset.status))).toEqual([
      ["played"],
      ["missed"],
    ])
  })
})

describe("workOn", () => {
  test("names the bars with the most to fix, worst first, and no bar that went well", () => {
    const bar = "0.6.4 0.6.4 0.6.4 0.6.4"
    // Bars 1 and 4 are clean, bar 2 has one note late, and bar 3 misses two.
    const played = [0, 500, 1000, 1500, 2000, 2560, 3000, 3500, 4000, 4500, 6000, 6500, 7000, 7500]
    const { report } = graded(Array(4).fill(bar).join(" | "), played)

    expect(workOn(report)).toEqual([
      { bar: 2, why: "2 missed" },
      { bar: 1, why: "1 late" },
    ])
    expect(workOn(report, 1)).toEqual([{ bar: 2, why: "2 missed" }])
  })

  test("says early or late of the notes that are off, not of the bar's average", () => {
    // Offbeat 8ths, which cannot move the pulse: three 15 ms early, inside the window, and one 40 ms late.
    const late = graded(Array(8).fill("0.6.8").join(" "), [0, 235, 500, 735, 1000, 1290, 1500, 1735])
    expect(workOn(late.report)).toEqual([{ bar: 0, why: "1 late" }])

    const both = graded("0.6.4 0.6.4 0.6.4 0.6.4", [0, 440, 1000, 1570])
    expect(workOn(both.report)).toEqual([{ bar: 0, why: "1 early, 1 late" }])
  })
})
