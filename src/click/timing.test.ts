import { expect, test } from "bun:test"
import { clickOptionsOfTimeSignature, summarize, tolerance } from "./timing.ts"

const clickOf = (numerator: number, denominator: number) => clickOptionsOfTimeSignature({ numerator, denominator })

test("a simple meter clicks each written beat", () => {
  expect([clickOf(2, 4), clickOf(3, 4), clickOf(4, 4), clickOf(5, 4), clickOf(7, 8)]).toEqual([
    { beatsPerBar: 2, subdivision: 1 },
    { beatsPerBar: 3, subdivision: 1 },
    { beatsPerBar: 4, subdivision: 1 },
    { beatsPerBar: 5, subdivision: 1 },
    { beatsPerBar: 7, subdivision: 1 },
  ])
})

test("a compound meter clicks its dotted beats and scores the eighths in each", () => {
  expect([clickOf(6, 8), clickOf(9, 8), clickOf(12, 8)]).toEqual([
    { beatsPerBar: 2, subdivision: 3 },
    { beatsPerBar: 3, subdivision: 3 },
    { beatsPerBar: 4, subdivision: 3 },
  ])
})

test("3/8 and 3/4 are simple: three is too few dotted beats to click", () => {
  expect([clickOf(3, 8), clickOf(3, 4), clickOf(6, 4)]).toEqual([
    { beatsPerBar: 3, subdivision: 1 },
    { beatsPerBar: 3, subdivision: 1 },
    { beatsPerBar: 6, subdivision: 1 },
  ])
})

test("15/8 and 15/16 are odd meters, not compound: they click each written beat", () => {
  expect([clickOf(15, 8), clickOf(15, 16)]).toEqual([
    { beatsPerBar: 15, subdivision: 1 },
    { beatsPerBar: 15, subdivision: 1 },
  ])
})

test("the tolerance curve passes through its anchors, clamped outside them", () => {
  expect(tolerance(75)).toEqual({ tightMs: 15, okMs: 38 })
  expect(tolerance(125)).toEqual({ tightMs: 13, okMs: 33 })
  expect(tolerance(250)).toEqual({ tightMs: 11, okMs: 27 })
  expect(tolerance(500)).toEqual({ tightMs: 8, okMs: 20 })
  expect(tolerance(1000)).toEqual({ tightMs: 8, okMs: 20 })
  expect(tolerance(40)).toEqual({ tightMs: 15, okMs: 38 })
})

test("both windows narrow with every ms of gap between the outer anchors, without a jump", () => {
  // A step at an anchor would drop a window by whole ms at once.
  for (let gapMs = 75; gapMs < 500; gapMs++) {
    const [at, next] = [tolerance(gapMs), tolerance(gapMs + 1)]
    for (const drop of [at.tightMs - next.tightMs, at.okMs - next.okMs]) {
      expect(drop).toBeGreaterThan(0)
      expect(drop).toBeLessThan(0.2)
    }
  }
})

test("a higher strictness narrows both windows, a lower one widens them", () => {
  expect(tolerance(500, 2)).toEqual({ tightMs: 4, okMs: 10 })
  expect(tolerance(75, 2)).toEqual({ tightMs: 7.5, okMs: 19 })
  expect(tolerance(500, 0.5)).toEqual({ tightMs: 16, okMs: 40 })
})

test("summarize grades each note by the band at its own gap", () => {
  // 12 ms is outside the 500 ms gap's tight window and inside the 75 ms one's.
  const summary = summarize([
    { offsetMs: 12, gapMs: 500 },
    { offsetMs: 12, gapMs: 75 },
  ])
  expect(summary.tight).toBe(0.5)
  expect(summary.ok).toBe(1)
  // The band given replaces the curve: the note is outside ±10 ms but inside ±25 ms.
  const custom = summarize([{ offsetMs: 12, gapMs: 75 }], () => ({ tightMs: 10, okMs: 25 }))
  expect(custom.tight).toBe(0)
  expect(custom.ok).toBe(1)
})
