import { describe, expect, test } from "bun:test"
import { readPhrase } from "./phrase.ts"
import { readTake, type TakeOptions } from "./take.ts"

const BPM = 100
const SLOT_MS = 60_000 / BPM / 4

/** Note times (ms after the first beat) for notes at `slots` (16ths), heard `delayMs` late, each a few ms off. */
function notesAt(slots: ReadonlyArray<number>, delayMs = 30, extra: ReadonlyArray<number> = []): ReadonlyArray<number> {
  const jitter = (i: number) => ((i * 7) % 5) * 4 - 8
  return [...slots.map((s, i) => s * SLOT_MS + delayMs + jitter(i)), ...extra].sort((a, b) => a - b)
}

const options = (o: Partial<TakeOptions> = {}): TakeOptions => ({ bpm: BPM, expectedDelayMs: 20, shift: 0, ...o })
const rhythmOf = (slots: ReadonlyArray<number>, extra: ReadonlyArray<number> = []) =>
  rhythm(readTake(notesAt(slots, 30, extra), options()).tex)

/** What alphaTab reads from the take's alphaTex, bar by bar: duration, then "r" for a rest, "." for a dot, "[n/d]" for a tuplet, "~" for a tie. */
function rhythm(tex: string | null): string {
  if (tex === null) throw new Error("no phrase")
  const read = readPhrase(tex, null)
  if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
  const staff = read.score.tracks[0]!.staves[0]!
  expect(staff.showSlash && !staff.showStandardNotation && !staff.showTablature).toBe(true)
  return staff.bars
    .map((bar) =>
      bar.voices[0]!.beats.map(
        (b) =>
          `${b.duration}${b.isRest ? "r" : ""}${".".repeat(b.dots)}${b.tupletNumerator > 0 ? `[${b.tupletNumerator}/${b.tupletDenominator}]` : ""}${b.notes.some((n) => n.isTieDestination) ? "~" : ""}`,
      ).join(" "),
    )
    .join(" | ")
}

const BEAT_MS = 60_000 / BPM

/** Note times (ms after the first beat) for notes at `beats`, heard `delayMs` late, with the same small jitter. */
function notesAtBeats(beats: ReadonlyArray<number>, delayMs = 30): ReadonlyArray<number> {
  const jitter = (i: number) => ((i * 7) % 5) * 4 - 8
  return beats.map((b, i) => b * BEAT_MS + delayMs + jitter(i)).sort((a, b) => a - b)
}

const repeat = (token: string, count: number) => Array.from({ length: count }, () => token).join(" ")

describe("readTake", () => {
  test("snaps notes to 16ths and rests until the first note", () => {
    const reading = readTake(notesAt([2, 4, 6, 8, 10, 12, 14]), options())
    expect(rhythm(reading.tex)).toBe("8r 8 8 8 8 8 8 8")
    expect(reading.delayMs).toBeCloseTo(30, -1)
    expect(reading.driftingBars).toEqual([])
  })

  test("a note holds until the next one, tied across bar lines, and the last fills its bar", () => {
    expect(rhythmOf([0, 6, 20])).toBe("4. 8 2~ | 4~ 4 2~")
    expect(rhythmOf([0, 32])).toBe("1 | 1~ | 1")
  })

  test("bars before the first note are left out", () => {
    expect(rhythmOf([16, 24])).toBe("2 2")
  })

  test("the strings of a strum are one note", () => {
    const strum = [0, 1, 2, 3, 4, 5].map((i) => 8 * SLOT_MS + 30 + i * 12)
    expect(rhythmOf([0], strum)).toBe("2 2")
  })

  test("a sound during the count-in is not a note", () => {
    expect(rhythmOf([0, 8], [-4 * SLOT_MS + 30])).toBe("2 2")
  })

  test("the expected delay picks the slot, and a shift moves a take that read a slot off", () => {
    const late = notesAt([0, 4, 8, 12], 120)
    expect(readTake(late, options({ expectedDelayMs: 100 })).delayMs).toBeCloseTo(120, -1)
    expect(rhythm(readTake(late, options({ expectedDelayMs: 100 })).tex)).toBe("4 4 4 4")

    expect(readTake(late, options({ expectedDelayMs: 0 })).delayMs).toBeCloseTo(-30, -1)
    expect(rhythm(readTake(late, options({ expectedDelayMs: 0 })).tex)).toBe("16r 16 8~ 16~ 16 8~ 16~ 16 8~ 16~ 16 8~")
    expect(rhythm(readTake(late, options({ expectedDelayMs: 0, shift: -1 })).tex)).toBe("4 4 4 4")
  })

  test("a bar whose notes sit between slots is flagged", () => {
    const dragging = [16, 20, 24, 28].map((s) => (s + 0.45) * SLOT_MS + 30)
    const reading = readTake(notesAt([0, 2, 4, 6, 8, 10, 12, 14], 30, dragging), options())
    expect(reading.driftingBars.map((b) => b.bar)).toEqual([1])
    expect(reading.driftingBars[0]!.drift).toBeGreaterThan(0.25)
  })

  test("a take with no notes after the count-in has no phrase", () => {
    expect(readTake([], options()).tex).toBeNull()
  })

  test("a beat of sextuplets reads as sextuplet sixteenths", () => {
    const beats = Array.from({ length: 24 }, (_, i) => i / 6)
    const reading = readTake(notesAtBeats(beats), options())
    expect(rhythm(reading.tex)).toBe(repeat("16[6/4]", 24))
    expect(reading.unsureBeats).toEqual([])
  })

  test("a bar of three even pulses reads as half-note triplets over the bar", () => {
    const reading = readTake(notesAtBeats([0, 4 / 3, 8 / 3]), options())
    expect(rhythm(reading.tex)).toBe(repeat("2[3/2]", 3))
    expect(reading.unsureBeats).toEqual([])
  })

  test("a bar of five even pulses snaps to its grid when the expected delay is off", () => {
    const reading = readTake(
      [0, 0.8, 1.6, 2.4, 3.2].map((b) => b * BEAT_MS + 30),
      options({ expectedDelayMs: 0 }),
    )
    expect(rhythm(reading.tex)).toBe(repeat("4[5/4]", 5))
    expect(reading.delayMs).toBeCloseTo(30, 0)
    expect(reading.unsureBeats).toEqual([])
  })

  test("beats in one bar choose their own grids", () => {
    const beats = [0, 0.25, 0.5, 0.75, 1, 1 + 1 / 3, 1 + 2 / 3, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.25, 3.5, 3.75]
    const reading = readTake(notesAtBeats(beats), options())
    expect(rhythm(reading.tex)).toBe(
      `${repeat("16", 4)} ${repeat("8[3/2]", 3)} ${repeat("16[5/4]", 5)} ${repeat("16", 4)}`,
    )
    expect(reading.unsureBeats).toEqual([])
  })

  test("a stray note on a quintuplet point does not turn a 16th beat into a quintuplet, and flags the beat", () => {
    const beats = Array.from({ length: 16 }, (_, i) => i / 4)
    beats.push(1.4)
    const reading = readTake(notesAtBeats(beats), options())
    expect(rhythm(reading.tex)).toBe(repeat("16", 16))
    expect(reading.unsureBeats).toEqual([{ bar: 0, beat: 1, subdivision: 4 }])
  })

  test("a single stray note at a tuplet point stays on 16ths and flags the beat", () => {
    const reading = readTake([30, 0.2 * BEAT_MS + 30], options({ expectedDelayMs: 30 }))
    expect(rhythm(reading.tex)).toBe("16 16 8~ 4~ 2~")
    expect(reading.unsureBeats).toEqual([{ bar: 0, beat: 0, subdivision: 4 }])
  })

  test("onset strengths tip a beat between grids with equal hit counts", () => {
    const times = [0, 0.25, 0.4, 0.6, 0.75].map((b) => b * BEAT_MS + 30)
    const uniform = readTake(
      times.map((atMs) => ({ atMs, strength: 1 })),
      options({ expectedDelayMs: 30 }),
    )
    expect(uniform.unsureBeats).toEqual([{ bar: 0, beat: 0, subdivision: 4 }])
    const strengths = [1, 1, 10, 10, 1]
    const weighted = readTake(
      times.map((atMs, i) => ({ atMs, strength: strengths[i]! })),
      options({ expectedDelayMs: 30 }),
    )
    expect(weighted.unsureBeats).toEqual([{ bar: 0, beat: 0, subdivision: 5 }])
  })
})
