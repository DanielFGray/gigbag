import { describe, expect, test } from "bun:test"
import { chartClick, chordPractice, followChords, timeChords } from "./chord-practice.ts"
import { renderLyrics } from "./lyrics.ts"
import type { PitchNote } from "./pitch-notes.ts"

const practiceOf = (source: string, beatsPerBar = 4) => chordPractice(renderLyrics(source), beatsPerBar)

/** Open-position shapes, as MIDI pitches from the lowest string up. */
const SHAPES = {
  C: [48, 52, 55, 60, 64],
  D: [50, 57, 62, 66],
  D7: [50, 57, 60, 66],
  Em: [40, 47, 52, 55, 59, 64],
  F: [41, 48, 53, 57, 60, 65],
  G: [43, 47, 50, 55, 59, 67],
  "G/B": [47, 50, 55, 59, 67],
  Am: [45, 52, 57, 60, 64],
} as const

const note = (atMs: number, pitch: number, durationMs = 400, amplitude = 0.5): PitchNote => ({
  atMs,
  pitch,
  durationMs,
  amplitude,
  contourCents: [],
})

/** One strum of a shape, its strings 10 ms apart. */
const strum = (atMs: number, shape: keyof typeof SHAPES) => SHAPES[shape].map((pitch, i) => note(atMs + i * 10, pitch))

/** A shape strummed once a second. */
const playing = (...shapes: ReadonlyArray<keyof typeof SHAPES>) => shapes.flatMap((shape, i) => strum(i * 1000, shape))

const follow = (source: string, notes: ReadonlyArray<PitchNote>) => followChords(practiceOf(source).changes, notes)

describe("own-pace chord practice", () => {
  test("a chord strummed again is one change, and a wrong chord is not heard", () => {
    // Am holds C's root and third, but its lowest note is not one of C's.
    expect(follow("[C]one [G]two [C]three [F]four", playing("C", "C", "G", "Am", "F"))).toEqual([0, 2000, null, 4000])
  })

  test("equally complete matches use the earliest heard changes", () => {
    expect(
      follow(
        "[C] [G] [F]",
        (["G", "F", "G", "F"] as const).flatMap((shape, i) => strum(i * 500, shape)),
      ),
    ).toEqual([null, 0, 500])
  })

  test("a skipped chord is missed alone, though it is played later in the song", () => {
    const heard = follow("[G]a [D]b [Em]c [C]d [G]e [D]f", playing("G", "Em", "C", "G", "D"))
    expect(heard).toEqual([0, null, 1000, 2000, 3000, 4000])
  })

  test("the root and the notes that set a chord apart are enough, in any octave", () => {
    // C with no fifth, high up; then the root and fifth alone, which could be C minor.
    expect(follow("[C]one", [note(0, 72), note(5, 76)])).toEqual([0])
    expect(follow("[C]one", [note(0, 48), note(5, 55)])).toEqual([null])
  })

  test("a strum keeps its notes even when the next attack is nearer", () => {
    expect(follow("[C]one", [note(0, 48, 150, 0.6), note(100, 52, 150, 0.6), note(180, 55, 150, 0.6)])).toEqual([0])
  })

  test("quiet stray notes cannot veto the bass of a chord", () => {
    expect(follow("[C]one", [note(0, 42, 400, 0.001), note(0, 48, 400, 0.6), note(0, 52, 400, 0.6)])).toEqual([0])
    expect(follow("[G/B]one", [note(0, 43, 400, 0.001), ...strum(0, "G/B")])).toEqual([0])
    expect(follow("[G/B]one", [note(0, 47, 400, 0.001), ...strum(0, "G")])).toEqual([null])
  })

  test("an overtone basic-pitch hears does not stand in for a missing note", () => {
    // C minor, with its root's fifth harmonic heard faintly as the major third.
    const minor = [note(0, 48, 400, 0.8), note(5, 55), note(10, 63), note(15, 76, 400, 0.4)]
    expect(follow("[C]one", minor)).toEqual([null])
  })

  test("one note struck again while another chord rings is not a chord", () => {
    const notes = [...strum(0, "Am").map((n) => ({ ...n, durationMs: 1300 })), note(400, 64)]
    expect(follow("[C]one", notes)).toEqual([null])
  })

  test("a chord and its seventh or slash bass are told apart", () => {
    expect(follow("[D7]a [D]b", playing("D7", "D"))).toEqual([0, 1000])
    expect(follow("[D]a [D7]b", playing("D", "D", "D7"))).toEqual([0, 2000])
    expect(follow("[G]a [G/B]b [Am]c", playing("G", "G/B", "Am"))).toEqual([0, 1000, 2000])
    expect(follow("[G/B]a", playing("G"))).toEqual([null])
  })

  test("a picked chord is heard once its notes ring together", () => {
    const picked = [note(0, 45, 1500), note(300, 52, 1200), note(600, 57, 900), note(900, 60, 600)]
    expect(follow("[Am]one", picked)).toEqual([900])
  })

  test("a chart may hold 2,000 chords with its repeats played out, and no more", () => {
    expect(practiceOf("[C] [G] [x1000]").changes).toHaveLength(2000)
    expect(() => practiceOf("[C] [G] [x1001]")).toThrow(RangeError)
    expect(() => practiceOf("[C]a [x1000]\n[G]b [x1001]")).toThrow(RangeError)
    expect(() => practiceOf("[C] [G] [x99999999999999999999]")).toThrow(RangeError)
  })

  test("a chord written again before another is one change", () => {
    // Nothing audible marks the second C, so a player who holds it has missed nothing.
    expect(follow("[C]a [C]b [G]c", playing("C", "G"))).toEqual([0, 1000])
    expect(follow("[C]a [x2]\n[G]b", playing("C", "G"))).toEqual([0, 1000])
  })

  test("N.C., bar lines and a repeated line", () => {
    const { changes } = practiceOf("[|] [C] [N.C.] [G] [|] [x2]")
    expect(changes.map((change) => change.chord)).toEqual(["C", "G", "C", "G"])
  })
})

describe("chord practice against a click", () => {
  const beatsOf = (source: string, beatsPerBar = 4) => practiceOf(source, beatsPerBar).beats

  test("bar lines and beat slashes say which beat each chord falls on", () => {
    // Bars: C; C held through an empty bar; F then G at the half; Am on beat 3 after two slashes.
    expect(beatsOf("[|] [C] [|]   [|] [F] [G] [|] [/] [/] [Am] [/] [|]")).toEqual([0, 8, 10, 14])
    expect(beatsOf("[|] [C] [/] [G] [|]")).toEqual([0, 2])
    expect(beatsOf("[G] [|] [D]oh [Em]my [|]", 3)).toEqual([0, 3, 4.5])
  })

  test("a chart that leaves a chord or a sung line out of its bars has no beats", () => {
    expect(beatsOf("[C]one [G]two")).toBeNull()
    expect(beatsOf("[|] [C] [|]\nwords with no chord\n[|] [G] [|]")).toBeNull()
    expect(beatsOf("{title: Song}\n{start_of_verse}\n[|] [C] [|] [G] [|]\n\n{end_of_verse}")).toEqual([0, 4])
  })

  test("each change reports how early or late it came, and an absent chord is missed", () => {
    const { changes, beats } = practiceOf("[|] [C] [|] [G] [|] [Am] [|] [F] [|]")
    // 120 bpm: bars are due at 0, 2000, 4000 and 6000 ms. Am is never played.
    const notes = [...strum(-60, "C"), ...strum(1000, "C"), ...strum(2150, "G"), ...strum(6000, "F")]
    expect(timeChords(changes, beats!, notes, 120)).toEqual([
      { atMs: -60, offsetMs: -60 },
      { atMs: 2150, offsetMs: 150 },
      null,
      { atMs: 6000, offsetMs: 0 },
    ])
  })

  test("click matches are chronological and one-to-one", () => {
    const { changes, beats } = practiceOf("[|] [C] [|] [G] [|]")
    expect(timeChords(changes, beats!, [...strum(500, "G"), ...strum(1200, "C")], 120)).toEqual([
      { atMs: 1200, offsetMs: 1200 },
      null,
    ])
  })

  test("a heard chord more than four beats from its due time is missed", () => {
    const { changes, beats } = practiceOf("[|] [Am] [|]")
    expect(timeChords(changes, beats!, strum(2500, "Am"), 120)).toEqual([null])
  })

  test("a chord heard past the beat of the change either side of it is missed", () => {
    // 120 bpm: C is due at 0, G at 1000 and F at 2000 ms, all within four beats of each other.
    const { changes, beats } = practiceOf("[|] [C] [G] [|] [F] [|]")
    const timed = (atMs: number, shape: keyof typeof SHAPES) => timeChords(changes, beats!, strum(atMs, shape), 120)
    expect(timed(900, "C")).toEqual([{ atMs: 900, offsetMs: 900 }, null, null])
    expect(timed(1100, "C")).toEqual([null, null, null])
    expect(timed(1100, "F")).toEqual([null, null, { atMs: 1100, offsetMs: -900 }])
    expect(timed(900, "F")).toEqual([null, null, null])
  })

  test("the chart's tempo and meter set the click", () => {
    expect(chartClick("{tempo: 96}\n{time: 3/4}\n[C]one")).toEqual({ bpm: 96, beatsPerBar: 3 })
    expect(chartClick("{time: 6/8}")).toEqual({ bpm: null, beatsPerBar: 2 })
    expect(chartClick("[C]one")).toEqual({ bpm: null, beatsPerBar: 4 })
  })
})
