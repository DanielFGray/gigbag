import { describe, expect, test } from "bun:test"
import { GUITAR_STANDARD_TUNING, noteName, signedCents, tunePitch, tuningStatus } from "./tuning.ts"

/** Equal temperament with A4 at 440 Hz. */
const hzOf = (midi: number): number => 440 * 2 ** ((midi - 69) / 12)

describe("tuning", () => {
  test("names notes with sharps and octaves", () => {
    expect([0, 40, 60, 61, 69, 70, 127].map(noteName)).toEqual(["C-1", "E2", "C4", "C#4", "A4", "A#4", "G9"])
  })

  test("guitar standard tuning targets each string, low to high", () => {
    expect(GUITAR_STANDARD_TUNING.map((string) => `${string.label}:${string.name}`)).toEqual([
      "6th string:E2",
      "5th string:A2",
      "4th string:D3",
      "3rd string:G3",
      "2nd string:B3",
      "1st string:E4",
    ])
    for (const string of GUITAR_STANDARD_TUNING) {
      const tuned = tunePitch(hzOf(string.midi), "guitar")
      expect(tuned.note).toBe(string.name)
      expect(tuned.string).toBe(string)
      expect(tuned.targetMidi).toBe(string.midi)
      expect(Math.abs(tuned.cents)).toBeLessThan(0.01)
      expect(tuned.inTune).toBe(true)
      expect(tuningStatus(tuned.cents)).toBe("in tune")
    }
  })

  test("guitar mode reports cents sharp or flat from the nearest string", () => {
    const sharp = tunePitch(hzOf(45 + 0.3), "guitar")
    expect(sharp.note).toBe("A2")
    expect(sharp.cents).toBeCloseTo(30, 6)
    expect(sharp.inTune).toBe(false)
    expect(tuningStatus(sharp.cents)).toBe("tune down")
    const flat = tunePitch(hzOf(64 - 0.08), "guitar")
    expect(flat.note).toBe("E4")
    expect(flat.cents).toBeCloseTo(-8, 6)
    expect(tuningStatus(flat.cents)).toBe("tune up")
    // E3 (52) is nearer D3 (50) than G3 (55).
    expect(tunePitch(hzOf(52), "guitar").note).toBe("D3")
  })

  test("chromatic mode targets the nearest semitone and names it", () => {
    const a = tunePitch(440, "chromatic")
    expect(a.note).toBe("A4")
    expect(a.string).toBeNull()
    expect(Math.abs(a.cents)).toBeLessThan(0.01)
    expect(a.inTune).toBe(true)
    const sharp = tunePitch(hzOf(61.12), "chromatic")
    expect(sharp.note).toBe("C#4")
    expect(sharp.targetMidi).toBe(61)
    expect(sharp.cents).toBeCloseTo(12, 6)
    expect(sharp.inTune).toBe(false)
    expect(tuningStatus(sharp.cents)).toBe("tune down")
    // Just over the ±5 cent window is out of tune.
    expect(tunePitch(hzOf(69 + 0.06), "chromatic").inTune).toBe(false)
    expect(tunePitch(hzOf(69 - 0.04), "chromatic").inTune).toBe(true)
  })

  test("formats cents with a sign and whole cents", () => {
    expect(signedCents(12.4)).toBe("+12 cents")
    expect(signedCents(-10.6)).toBe("−11 cents")
    expect(signedCents(0)).toBe("±0 cents")
  })
})
