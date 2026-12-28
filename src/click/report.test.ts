import { describe, expect, test } from "bun:test"
import type { ClickEvent } from "./engine.ts"
import { chartRangeMs, hitTiles, meterFill, signedMs, takeStatus } from "./report.ts"
import { NEW_TAKE, takeStep } from "./take.ts"
import { tolerance } from "./timing.ts"

const fold = (events: ReadonlyArray<ClickEvent>) => events.reduce(takeStep, NEW_TAKE)

const opened: ReadonlyArray<ClickEvent> = [
  { _tag: "Listening", device: "USB mic", reportedLatencyMs: 20 },
  { _tag: "Beat", beat: 0 },
]

describe("a take's words", () => {
  test("tell the player what to do at each stage, counting in by the click's bar", () => {
    expect(takeStatus(NEW_TAKE, true, 4)).toBe("Opening the microphone…")
    expect(takeStatus(fold(opened), true, 4)).toBe("Count-in 1 of 8: listen while the mic measures the click.")
    expect(takeStatus(fold(opened), true, 3)).toBe("Count-in 1 of 6: listen while the mic measures the click.")
    const playing = fold([
      ...opened,
      { _tag: "MeasuredLatency", latencyMs: 87.4, clickLeak: 0.1 },
      { _tag: "Note", atMs: 90 },
    ])
    expect(takeStatus(playing, true, 4)).toBe("Play. Speaker-to-mic delay 87 ms.")
    expect(takeStatus(playing, false, 4)).toBe("Stopped after 1 note.")
  })

  test("say why a take cannot be scored, during it and after it stops", () => {
    const missed = fold([...opened, { _tag: "MissedClick" }])
    expect(takeStatus(missed, true, 4)).toContain("did not hear the click")
    expect(takeStatus(missed, false, 4)).toContain("did not hear the click")
    expect(takeStatus(fold([{ _tag: "Failed", reason: "Microphone access was refused." }]), false, 4)).toBe(
      "Microphone access was refused.",
    )
  })

  test("summarise the notes as the player would say it", () => {
    expect(hitTiles([])).toEqual([
      ["Notes", "0"],
      ["Average", "—"],
      ["Spread", "—"],
      ["In the tight window", "—"],
    ])
    const hits = [-20, -4, -6].map((offsetMs, beat) => ({ offsetMs, beat, step: 0, gapMs: 250 }))
    expect(hitTiles(hits)).toEqual([
      ["Notes", "3"],
      ["Average", "−10.0 ms rushing"],
      ["Spread", "±7.1 ms"],
      ["Within ±11 ms", "67%"],
    ])
    expect(signedMs(4.25)).toBe("+4.3 ms")
    expect(signedMs(0)).toBe("±0.0 ms")
  })

  test("name the window the notes share, and say so when their gaps differ", () => {
    const pair = (offsetMs: number, gapMs: number) => ({ offsetMs, gapMs })
    expect(hitTiles([pair(-3, 500), pair(2, 500)]).at(-1)).toEqual(["Within ±8 ms", "100%"])
    expect(hitTiles([pair(-3, 500), pair(12, 500)]).at(-1)).toEqual(["Within ±8 ms", "50%"])
    // 12 ms is inside the 75 ms gap's window and outside the 500 ms one's.
    expect(hitTiles([pair(12, 500), pair(12, 75)]).at(-1)).toEqual(["In the tight window", "50%"])
    // A band given replaces the curve, in the label and in the count alike.
    const band = () => ({ tightMs: 20, okMs: 50 })
    expect(hitTiles([pair(12, 500), pair(25, 500)], band).at(-1)).toEqual(["Within ±20 ms", "50%"])
    // A window that is not a whole number is named to the offsets' 0.1 ms: 7.5 ms, not the 8 that would hold 7.8.
    const strict = (gapMs: number) => tolerance(gapMs, 2)
    expect(hitTiles([pair(7.8, 75), pair(2, 75)], strict).at(-1)).toEqual(["Within ±7.5 ms", "50%"])
    // Triplets at 120 BPM: a window of 12.33… ms.
    expect(hitTiles([pair(2, 500 / 3)]).at(-1)).toEqual(["Within ±12.3 ms", "100%"])
    // Sixteenths at 133 BPM: the gaps between written times differ only by float error.
    const writtenMs = Array.from({ length: 9 }, (_, i) => (i * 60_000) / 133 / 4)
    const onTime = writtenMs.slice(0, 8).map((atMs, i) => pair(0, writtenMs[i + 1]! - atMs))
    expect(new Set(onTime.map((hit) => hit.gapMs)).size).toBeGreaterThan(1)
    expect(hitTiles(onTime).at(-1)).toEqual(["Within ±13.5 ms", "100%"])
  })
})

test("the mic meter runs from -60 dBFS to full scale", () => {
  expect([0, 0.001, 1, 2].map(meterFill)).toEqual([0, 0, 1, 1])
  expect(meterFill(0.01)).toBeCloseTo(1 / 3)
})

test("the offset chart reaches twice the tight band, or past the widest note in 10 ms steps", () => {
  expect(chartRangeMs([])).toBe(16)
  expect(chartRangeMs([{ offsetMs: -34, gapMs: 500 }])).toBe(40)
  // The tightest window sets the floor: 2 × 15 at a 75 ms gap.
  expect(chartRangeMs([{ offsetMs: -5, gapMs: 75 }])).toBe(30)
  // Gaps that differ: the floor is 2 × 8 from the 500 ms note, not 2 × 15.
  expect(
    chartRangeMs([
      { offsetMs: -5, gapMs: 75 },
      { offsetMs: -5, gapMs: 500 },
    ]),
  ).toBe(16)
  expect(chartRangeMs([{ offsetMs: -5, gapMs: 75 }], () => ({ tightMs: 30, okMs: 75 }))).toBe(60)
})
