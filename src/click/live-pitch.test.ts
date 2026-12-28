import { expect, test } from "bun:test"
import { KEPT_READINGS, PitchFeed } from "./live-pitch.ts"

const at = (atMs: number) => ({ atMs, hz: 110, midi: 45, clarity: 1 })

test("a long session keeps the newest readings and drops the rest", () => {
  const feed = new PitchFeed()
  for (let i = 0; i < KEPT_READINGS + 5; i++) feed.add(at(i * 10))
  const readings = feed.getReadings()
  expect(readings).toHaveLength(KEPT_READINGS)
  expect([readings[0]!.atMs, readings.at(-1)!.atMs]).toEqual([50, (KEPT_READINGS + 4) * 10])
})
