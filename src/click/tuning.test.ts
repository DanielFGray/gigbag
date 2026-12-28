import { expect, test } from "bun:test"
import { GUITAR_STRINGS, noteName, signedCents, tunePitch } from "./tuning.ts"

test("names notes with sharps and octaves", () => {
  expect([0, 40, 60, 61, 69, 70, 127].map(noteName)).toEqual(["C-1", "E2", "C4", "C#4", "A4", "A#4", "G9"])
})

test("each open string of a guitar is in tune at its published frequency", () => {
  // Equal temperament at A4 = 440 Hz, as tuning charts print it.
  const chart = [
    ["6th string", "E2", 82.41],
    ["5th string", "A2", 110],
    ["4th string", "D3", 146.83],
    ["3rd string", "G3", 196],
    ["2nd string", "B3", 246.94],
    ["1st string", "E4", 329.63],
  ] as const
  expect(GUITAR_STRINGS.map(({ label, midi }) => [label, noteName(midi)])).toEqual(
    chart.map(([label, note]) => [label, note]),
  )
  for (const [, note, hz] of chart) {
    const tuned = tunePitch(69 + 12 * Math.log2(hz / 440), "guitar")
    expect([noteName(tuned.targetMidi), tuned.status]).toEqual([note, "in tune"])
    expect(Math.abs(tuned.cents)).toBeLessThan(0.1)
  }
})

test("says how far off the nearest string or semitone a pitch is, and which way to turn", () => {
  const read = (midi: number, mode: "guitar" | "chromatic") => {
    const { targetMidi, cents, status } = tunePitch(midi, mode)
    return [noteName(targetMidi), Math.round(cents), status]
  }
  expect(read(45.3, "guitar")).toEqual(["A2", 30, "tune down"])
  expect(read(63.92, "guitar")).toEqual(["E4", -8, "tune up"])
  // E3 is two semitones from D3 and three from G3; to a chromatic tuner it is simply E3.
  expect(read(52, "guitar")).toEqual(["D3", 200, "tune down"])
  expect(read(52, "chromatic")).toEqual(["E3", 0, "in tune"])
  // In tune reaches 5 cents either side.
  expect(read(69.04, "chromatic")).toEqual(["A4", 4, "in tune"])
  expect(read(68.96, "chromatic")).toEqual(["A4", -4, "in tune"])
  expect(read(69.06, "chromatic")).toEqual(["A4", 6, "tune down"])
})

test("formats cents with a sign and whole cents", () => {
  expect([12.4, -10.6, 0].map(signedCents)).toEqual(["+12 cents", "−11 cents", "±0 cents"])
})
