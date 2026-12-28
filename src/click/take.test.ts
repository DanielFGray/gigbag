import { describe, expect, test } from "bun:test"
import type { ClickEvent } from "./engine.ts"
import { NEW_TAKE, takeHits, takeStep } from "./take.ts"

const fold = (events: ReadonlyArray<ClickEvent>) => events.reduce(takeStep, NEW_TAKE)

const opened: ReadonlyArray<ClickEvent> = [
  { _tag: "Listening", device: "USB mic", reportedLatencyMs: 20 },
  { _tag: "Beat", beat: 0 },
]

describe("a take", () => {
  test("places each note against the click the player heard", () => {
    // 120 BPM: a beat is 500 ms, and the mic hears each click 80 ms after it is scheduled.
    const take = fold([
      ...opened,
      { _tag: "MeasuredLatency", latencyMs: 80, clickLeak: 0 },
      { _tag: "Note", atMs: 75 },
      { _tag: "Note", atMs: 586 },
      { _tag: "Note", atMs: 830 },
    ])
    expect(takeHits(take, 120, 1).map((hit) => [hit.beat, hit.step, Math.round(hit.offsetMs), hit.gapMs])).toEqual([
      [0, 0, -5, 500],
      [1, 0, 6, 500],
      [2, 0, -250, 500],
    ])
    expect(takeHits(take, 120, 2).map((hit) => [hit.beat, hit.step, Math.round(hit.offsetMs), hit.gapMs])).toEqual([
      [0, 0, -5, 250],
      [1, 0, 6, 250],
      [1, 1, 0, 250],
    ])
  })

  test("after a missed click it keeps the notes and the browser's delay, but scores nothing", () => {
    const take = fold([...opened, { _tag: "MissedClick" }, { _tag: "Note", atMs: 620 }])
    expect(take.missedClick).toBe(true)
    expect(take.failure).toBeNull()
    expect(take.notesMs).toEqual([620])
    expect(take.reportedLatencyMs).toBe(20)
    expect(takeHits(take, 100, 1)).toEqual([])
  })

  test("live pitch changes nothing in the take, so it can neither be graded nor render the take again", () => {
    const take = fold([...opened, { _tag: "Note", atMs: 500 }])
    expect(takeStep(take, { _tag: "Pitch", pitch: { atMs: 510, hz: 440, midi: 69, clarity: 0.98 } })).toBe(take)
  })
})
