import { expect, test } from "bun:test"
import { clickOptionsOfTimeSignature } from "./timing.ts"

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
