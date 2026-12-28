import { describe, expect, test } from "bun:test"
import { scoreOf } from "../../test/score.ts"
import type { PitchNote } from "./pitch-notes.ts"
import { gradeTake } from "./score-take.ts"

const envelope = { rateHz: 100 as const, levels: "" }

/** A transcribed low E at `atMs` on the click's clock. */
const heardE = (atMs: number): PitchNote => ({
  atMs,
  durationMs: 300,
  pitch: 40,
  amplitude: 0.8,
  contourCents: [0, 0, 0],
})

describe("gradeTake", () => {
  test("takes the latency off the heard times, and grades with the transcribed pitches", () => {
    const score = scoreOf("\\tempo 120 . 0.6.4 0.6.4 0.6.4 0.6.4")
    const take = { notesMs: [80, 580, 1080, 1580], latencyMs: 80, envelope }

    const report = gradeTake(score, { track: 0, speed: 1 }, take, [0, 500, 1000, 1500].map(heardE))
    expect(report.notes).toEqual([0, 500, 1000, 1500])
    expect(report.onsets.map((onset) => onset.grade)).toEqual(["tight", "tight", "tight", "tight"])
    expect(report.pitch).toMatchObject(Array(4).fill({ verdict: "right" }))
    expect(gradeTake(score, { track: 0, speed: 1 }, take).pitch).toBe("timing only")
  })

  test("a run from the middle of the piece keeps each note's place in the piece's figures", () => {
    // Bar 2 is four 8ths, then rests; bar 1 ends on an 8th, so bar 2's first note goes on from it.
    const score = scoreOf("\\tempo 120 . r.2 r.4 r.8 0.6.8 | 0.6.8 0.6.8 0.6.8 0.6.8 r.2")
    const run = { track: 0, bars: { first: 1, last: 1 }, speed: 1 }
    const report = gradeTake(score, run, { notesMs: [], latencyMs: 0, envelope })

    // Labelled alone, the run's first note would be a "first note" of its own, and this figure would occur once.
    expect(report.figures.map(({ figure, missed }) => [figure.place, figure.cell, missed])).toContainEqual([
      "on the beat",
      "even",
      2,
    ])
  })

  test("a drum track is graded on timing alone", () => {
    const score = scoreOf("\\tempo 120 . \\articulation K 36 \\instrument percussion :4 K K K K")
    const report = gradeTake(score, { track: 0, speed: 1 }, { notesMs: [0, 500], latencyMs: 0, envelope }, [heardE(0)])
    expect(report.pitch).toBe("timing only")
  })
})
