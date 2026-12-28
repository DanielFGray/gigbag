import { describe, expect, test } from "bun:test"
import { rhythmOfScore } from "../../test/rhythm.ts"
import type { OnsetPitches } from "./onset-pitches.ts"
import { readPhrase } from "./phrase.ts"
import { takeTab } from "./take-tab.ts"
import { readTake } from "./take.ts"

/** At 120 BPM a 16th is 125 ms. */
const SLOT_MS = 125

/** A note heard at `slot` (16ths from the first beat) that sounds for `slots`. */
type Heard = { readonly slot: number; readonly slots: number; readonly pitches: ReadonlyArray<number> }

function tabOf(notes: ReadonlyArray<Heard>, tuning?: ReadonlyArray<number>) {
  const reading = readTake(
    notes.map((n) => n.slot * SLOT_MS),
    { bpm: 120, meters: [{ numerator: 4, denominator: 4 }], expectedDelayMs: 0, shift: 0 },
  )
  const heard = notes.map((n): OnsetPitches | null =>
    n.pitches.length === 0
      ? null
      : {
          pitches: n.pitches,
          shape: n.pitches.length === 1 ? "single" : n.pitches.length === 2 ? "two-note" : "chord",
          soundsMs: n.slots * SLOT_MS,
        },
  )
  const tab = takeTab(reading, heard, tuning)
  const read = readPhrase(tab.tex!, null)
  if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
  const staff = read.score.tracks[0]!.staves[0]!
  const beats = staff.bars.flatMap((bar) => bar.voices[0]!.beats)
  return {
    ...tab,
    staff,
    rhythm: rhythmOfScore(read.score),
    /** The chord name above each beat, or "-". */
    names: beats.map((b) => b.chord?.name ?? "-"),
    /** The pitches of each beat that is not a rest. */
    sounded: beats.filter((b) => !b.isRest).map((b) => b.notes.map((n) => n.realValue).toSorted((x, y) => x - y)),
  }
}

describe("takeTab", () => {
  test("a note let go before the next is followed by a rest, and one held on is tied", () => {
    const { rhythm, sounded } = tabOf([
      { slot: 0, slots: 4, pitches: [40, 47] },
      { slot: 8, slots: 12, pitches: [52] },
      { slot: 20, slots: 4, pitches: [55] },
    ])
    expect(rhythm).toBe("4 4r 2 | 4~ 4 2r")
    expect(sounded).toEqual([[40, 47], [52], [52], [55]])
  })

  test("a gap shorter than a 16th is how a note is let go, not a rest", () => {
    const { rhythm } = tabOf([
      { slot: 0, slots: 3.1, pitches: [40] },
      { slot: 4, slots: 40, pitches: [43] },
    ])
    expect(rhythm).toBe("4 4 2~")
  })

  test("a note let go inside a triplet rests on the triplet's grid", () => {
    const third = 4 / 3
    // The first note is let go nearest the triplet's second point, not the beat's second 16th.
    const notes = [0, 2 * third, 4, 4 + third, 4 + 2 * third].map((slot) => ({
      slot,
      slots: slot === 0 ? 1.6 : third,
      pitches: [40],
    }))
    const { rhythm } = tabOf([...notes, { slot: 8, slots: 8, pitches: [45] }])
    expect(rhythm).toBe("8[3/2] 8r[3/2] 8[3/2] 8[3/2] 8[3/2] 8[3/2] 2")
  })

  test("a note shorter than a 16th is still written, as a 16th", () => {
    const { rhythm, sounded } = tabOf([
      { slot: 0, slots: 0.2, pitches: [40] },
      { slot: 8, slots: 8, pitches: [45] },
    ])
    expect(rhythm).toBe("16 16r 8r 4r 2")
    expect(sounded).toEqual([[40], [45]])
  })

  test("a chord is written as its notes, with its name above where it changes", () => {
    const eMinor = [40, 47, 52, 55, 59, 64]
    const { names, sounded } = tabOf([
      { slot: 0, slots: 4, pitches: eMinor },
      { slot: 4, slots: 4, pitches: [52] },
      { slot: 8, slots: 4, pitches: eMinor },
      { slot: 12, slots: 4, pitches: [45, 52, 57, 61, 64] },
    ])
    expect(sounded[0]).toEqual(eMinor)
    expect(names).toEqual(["Em", "-", "-", "A"])
  })

  test("strings and frets follow the track's tuning", () => {
    const dropD = [38, 45, 50, 55, 59, 64]
    const { staff, sounded, leftOut } = tabOf([{ slot: 0, slots: 16, pitches: [38, 45] }], dropD)
    expect(staff.showTablature).toBe(true)
    expect(staff.tuning).toEqual(dropD.toReversed())
    expect(sounded).toEqual([[38, 45]])
    expect(leftOut).toEqual([])
  })

  test("an onset with no pitch to play is a dead note, and what the neck cannot hold is reported", () => {
    const { staff, sounded, leftOut } = tabOf([
      { slot: 0, slots: 4, pitches: [] },
      { slot: 4, slots: 4, pitches: [38] },
      { slot: 8, slots: 8, pitches: [40, 41] },
    ])
    const [first, second] = staff.bars[0]!.voices[0]!.beats
    expect([first!.notes[0]!.isDead, second!.notes[0]!.isDead]).toEqual([true, true])
    expect(sounded.at(-1)).toEqual([40])
    expect(leftOut).toEqual([
      { onset: 1, pitch: 38 },
      { onset: 2, pitch: 41 },
    ])
  })
})
