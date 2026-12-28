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
  test("a grace note stays with its written bar, and a note on a bar line with the bar it opens", () => {
    // The grace sounds before bar 2's line; 4000 ms, the line of bar 3, is a note that bar does not write.
    const { score, report } = graded("0.6.1 | 3.6{gr}.16 5.6.2 r.2 | r.1", [0, 2000, 4000])
    const bars = takeBars(score, report)

    expect(bars.map((bar) => bar.onsets.map((onset) => onset.atMs))).toEqual([[0], [1937.5, 2000], []])
    expect(bars.map((bar) => bar.extras)).toEqual([[], [], [4000]])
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
    // Bar 1 is clean, bar 2 has one note late, bar 3 misses two, and bar 4 has an extra note.
    const played = [0, 500, 1000, 1500, 2000, 2560, 3000, 3500, 4000, 4500, 6000, 6250, 6500, 7000, 7500]
    const { report } = graded(Array(4).fill(bar).join(" | "), played)

    expect(workOn(report)).toEqual([
      { bar: 2, why: "2 missed" },
      { bar: 1, why: "1 late" },
      { bar: 3, why: "1 extra" },
    ])
    expect(workOn(report, 1)).toEqual([{ bar: 2, why: "2 missed" }])
  })
})
