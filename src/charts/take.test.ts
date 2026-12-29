import { describe, expect, test } from "bun:test"
import { rhythmOfScore } from "../../test/rhythm.ts"
import { random } from "../click/synth.ts"
import { readPhrase } from "./phrase.ts"
import { readTake, takeTex, type TakeOptions } from "./take.ts"

const BPM = 100
const SLOT_MS = 60_000 / BPM / 4

/** Note times (ms after the first beat) for notes at `slots` (16ths), heard `delayMs` late, each a few ms off. */
function notesAt(slots: ReadonlyArray<number>, delayMs = 30, extra: ReadonlyArray<number> = []): ReadonlyArray<number> {
  const jitter = (i: number) => ((i * 7) % 5) * 4 - 8
  return [...slots.map((s, i) => s * SLOT_MS + delayMs + jitter(i)), ...extra].sort((a, b) => a - b)
}

const meter = (numerator: number, denominator: number, grouping?: ReadonlyArray<number>) =>
  grouping === undefined ? { numerator, denominator } : { numerator, denominator, grouping }
const options = (o: Partial<TakeOptions> = {}): TakeOptions => ({
  bpm: BPM,
  meters: [meter(4, 4)],
  expectedDelayMs: 20,
  shift: 0,
  ...o,
})
const rhythmOf = (slots: ReadonlyArray<number>, extra: ReadonlyArray<number> = []) =>
  rhythm(readTake(notesAt(slots, 30, extra), options()).tex)

/** The rhythm of notes at `slots` read in `meters`, each bar led by its time signature. */
const rhythmIn = (meters: TakeOptions["meters"], slots: ReadonlyArray<number>) => {
  const { tex } = readTake(notesAt(slots), options({ meters }))
  const read = readPhrase(tex!, null)
  if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
  const signatures = read.score.masterBars.map((b) => `${b.timeSignatureNumerator}/${b.timeSignatureDenominator}`)
  return rhythm(tex)
    .split(" | ")
    .map((bar, i) => `${signatures[i]}: ${bar}`)
}

/** What alphaTab reads from the take's alphaTex, as `rhythmOfScore` writes it. */
function rhythm(tex: string | null): string {
  if (tex === null) throw new Error("no phrase")
  const read = readPhrase(tex, null)
  if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
  const staff = read.score.tracks[0]!.staves[0]!
  expect(staff.showSlash && !staff.showStandardNotation && !staff.showTablature).toBe(true)
  return rhythmOfScore(read.score)
}

const BEAT_MS = 60_000 / BPM

/** Note times (ms after the first beat) for notes at `beats`, heard `delayMs` late, with the same small jitter. */
function notesAtBeats(beats: ReadonlyArray<number>, delayMs = 30): ReadonlyArray<number> {
  const jitter = (i: number) => ((i * 7) % 5) * 4 - 8
  return beats.map((b, i) => b * BEAT_MS + delayMs + jitter(i)).sort((a, b) => a - b)
}

/** A normally distributed number (Box and Muller) from `next`, uniform in [0, 1). */
const normal = (next: () => number) => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next())

const repeat = (token: string, count: number) => Array.from({ length: count }, () => token).join(" ")

describe("takeTex", () => {
  /** The chord name alphaTab reads above each beat, or "-". */
  const namesIn = (tex: string | null) => {
    const read = readPhrase(tex!, null)
    if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
    return read.score.tracks[0]!.staves[0]!.bars.flatMap((bar) => bar.voices[0]!.beats).map(
      (beat) => beat.chord?.name ?? "-",
    )
  }

  test("writes each chord name above its note, where the chord changes", () => {
    // A rest, a dotted note, a note that ties on, then triplets over the last beat.
    const reading = readTake(notesAtBeats([0.5, 1.25, 1.5, 3, 3 + 1 / 3, 3 + 2 / 3]), options())
    const tex = takeTex(reading, ["Am", "Am", "D/F#", null, "G", "Cm(maj7)"])
    expect(namesIn(tex)).toEqual(["-", "Am", "-", "-", "D/F#", "-", "-", "G", "Cm(maj7)"])
    expect(rhythm(tex)).toBe(rhythm(reading.tex))
  })

  test("keeps the chord through a single note and a power chord on its root", () => {
    const reading = readTake(notesAtBeats([0, 1, 2, 3, 4, 5]), options())
    const tex = takeTex(reading, ["Em", null, "Em", "E5", "Em", "A5"])
    expect(namesIn(tex).filter((name) => name !== "-")).toEqual(["Em", "A5"])
  })

  test("has nothing to write for a take with no notes", () => {
    expect(takeTex(readTake([], options()), [])).toBeNull()
  })
})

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

  test("a slow strum at a fast tempo is one note, though its last string is nearer the next 16th", () => {
    // At 160 BPM a 16th is 94 ms. The single notes fix the delay; the third note is a strum.
    const eighths = Array.from({ length: 8 }, (_, i) => i * 187.5)
    const notes = [...eighths, 375 + 25, 375 + 55].sort((a, b) => a - b)
    expect(rhythm(readTake(notes, options({ bpm: 160, expectedDelayMs: 0 })).tex)).toBe(repeat("8", 8))
  })

  test("a sound during the count-in is not a note", () => {
    expect(rhythmOf([0, 8], [-4 * SLOT_MS + 30])).toBe("2 2")
  })

  test("each written note keeps the time it was played, a strum its first string's", () => {
    // A count-in sound, a note, then a strum on the third beat, moved a slot by the shift.
    const notes = [-4 * SLOT_MS, 40, 8 * SLOT_MS + 30, 8 * SLOT_MS + 42, 8 * SLOT_MS + 54]
    expect(readTake(notes, options({ shift: 1 })).onsetsMs).toEqual([40, 8 * SLOT_MS + 30])
  })

  test("the expected delay picks the slot, and a shift moves a take that read a slot off", () => {
    const late = notesAt([0, 4, 8, 12], 120)
    expect(readTake(late, options({ expectedDelayMs: 100 })).delayMs).toBeCloseTo(120, -1)
    expect(rhythm(readTake(late, options({ expectedDelayMs: 100 })).tex)).toBe("4 4 4 4")

    expect(readTake(late, options({ expectedDelayMs: 0 })).delayMs).toBeCloseTo(-30, -1)
    expect(rhythm(readTake(late, options({ expectedDelayMs: 0 })).tex)).toBe("16r 16 8~ 16~ 16 8~ 16~ 16 8~ 16~ 16 8~")
    expect(rhythm(readTake(late, options({ expectedDelayMs: 0, shift: -1 })).tex)).toBe("4 4 4 4")
  })

  test("the delay stays within half a 16th of the expected one, however early or late the notes are", () => {
    // Half a 16th is 75 ms; these notes are 80 ms late, or as much early.
    const beats = [0, 0.2, 0.4, 0.6, 0.8, 1, 2, 3]
    const delayOf = (lateMs: number) =>
      readTake(
        beats.map((beat) => beat * BEAT_MS + lateMs),
        options({ expectedDelayMs: 0 }),
      ).delayMs
    expect(delayOf(80)).toBe(75)
    expect(delayOf(-80)).toBe(-75)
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
      options({ expectedDelayMs: 3 }),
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

  test("an odd meter fills bars of its own length, its values showing the 2+2+3 groups", () => {
    expect(rhythmIn([meter(7, 8)], [0, 14, 22])).toEqual(["7/8: 2 4.~", "7/8: 2 4."])
    expect(rhythmIn([meter(15, 16)], [0, 3, 15])).toEqual(["15/16: 8 16~ 16 2~ 8.~", "15/16: 2. 8.~"])
  })

  test("a compound meter groups by dotted beats", () => {
    expect(rhythmIn([meter(6, 8)], [0, 12, 14])).toEqual(["6/8: 2.", "6/8: 8 8 8~ 4.~"])
  })

  test("a grouping from the score shapes the values", () => {
    // 3+2+2 eighths in 16ths.
    expect(rhythmIn([meter(7, 8, [6, 4, 4])], [0])).toEqual(["7/8: 4. 2~"])
  })

  test("each bar takes its own meter, and the last one goes on", () => {
    expect(rhythmIn([meter(7, 8), meter(3, 4)], [14, 26, 38])).toEqual(["3/4: 2.", "3/4: 2.", "3/4: 2."])
  })

  test("a shift can move a take back past the first beat by more than a bar", () => {
    const reading = readTake(notesAt([0]), options({ meters: [meter(7, 8)], shift: -16 }))
    expect(rhythm(reading.tex)).toBe("2r 4r 8")
  })

  test("drifting bars are counted in the meter's bars", () => {
    // Slots 28 and 30 open the third bar of 7/8; counted 16 to a bar, they would be in the second.
    const onGrid = Array.from({ length: 14 }, (_, i) => i * 2)
    const dragging = [28, 30].map((s) => (s + 0.45) * SLOT_MS + 30)
    const reading = readTake(notesAt(onGrid, 30, dragging), options({ meters: [meter(7, 8)] }))
    expect(reading.driftingBars.map((b) => b.bar)).toEqual([2])
  })

  test("a meter the 16th grid cannot hold is refused", () => {
    expect(() => readTake(notesAt([0]), options({ meters: [meter(7, 32)] }))).toThrow("7/32")
  })

  test("a quintuplet beat inside a 7/8 bar reads as tuplets, the bar keeping its groups", () => {
    // The quintuplet fills the second quarter of the bar; a bar line cuts the fourth.
    const beats = [0, 1, 1.2, 1.4, 1.6, 1.8, 2]
    const reading = readTake(notesAtBeats(beats), options({ meters: [meter(7, 8)] }))
    expect(rhythm(reading.tex)).toBe("4 16[5/4] 16[5/4] 16[5/4] 16[5/4] 16[5/4] 4.")
    expect(reading.unsureBeats).toEqual([])
  })

  test("a beat a bar line cuts stays on the 16th grid", () => {
    // Quintuplet spacing over the fourth quarter of a 7/8 bar, across its bar line.
    const beats = [0, 3, 3.2, 3.4, 3.6, 3.8]
    const reading = readTake(notesAtBeats(beats), options({ meters: [meter(7, 8)] }))
    expect(rhythm(reading.tex)).toBe("2 4~ 16 16 | 16 16 8~ 4~ 4.~")
    expect(reading.unsureBeats).toEqual([])
  })

  test("five even notes over a 3/4 bar, which no undotted value writes, read as tied quintuplet 16ths", () => {
    // Each note lasts 3/5 of a quarter: three quintuplet 16ths.
    const notes = [0, 0.6, 1.2, 1.8, 2.4].map((beat) => beat * BEAT_MS)
    const { tex } = readTake(notes, options({ expectedDelayMs: 0, meters: [meter(3, 4)] }))
    expect(rhythm(tex)).toBe(repeat("16[5/4] 16[5/4]~ 16[5/4]~", 5))
  })

  test("inside a run of tuplets, a beat is written as simply as its notes allow", () => {
    const sixes = (beat: number) => Array.from({ length: 6 }, (_, i) => beat + i / 6)
    const threes = (beat: number) => Array.from({ length: 3 }, (_, i) => beat + i / 3)
    const [six, three] = [repeat("16[6/4]", 6), repeat("8[3/2]", 3)]
    const read = (beats: ReadonlyArray<number>) => rhythm(readTake(notesAtBeats(beats), options()).tex)
    expect(read([...sixes(0), ...threes(1), ...sixes(2), ...sixes(3)])).toBe(`${six} ${three} ${six} ${six}`)
    expect(read([...threes(0), 1, ...threes(2), ...threes(3)])).toBe(`${three} 4 ${three} ${three}`)
  })

  test("the dotted beats of a compound meter stay on 16ths", () => {
    // Triplet spacing over the first quarter of 6/8, which is not a beat of the meter.
    const beats = [0, 1 / 3, 2 / 3, 1, 1.5, 2, 2.5]
    for (const grouping of [undefined, [12]]) {
      const { tex } = readTake(notesAtBeats(beats), options({ meters: [meter(6, 8, grouping)] }))
      expect(rhythm(tex), `grouping ${grouping}`).not.toContain("[")
    }
  })

  test("one stray note does not make a tuplet, wherever it falls in a beat", () => {
    // Quarters at 60 BPM, where a stray note is farthest, in ms, from every 16th.
    for (const stray of [1 / 6, 0.2, 1 / 3, 0.4, 0.6, 2 / 3, 0.8, 5 / 6]) {
      const notes = [0, 1, 1 + stray, 2, 3].map((beat) => beat * 1000)
      const { tex } = readTake(notes, options({ bpm: 60, expectedDelayMs: 0 }))
      expect(rhythm(tex), `a note at ${stray} of a beat`).not.toContain("[")
    }
  })

  test("a beat between 16ths and a triplet is flagged, and a shift moves the flag with it", () => {
    // The second beat of the second bar: its notes are 30 ms from 16ths and 20 ms from a triplet.
    const straight = Array.from({ length: 32 }, (_, i) => i / 4).filter((beat) => beat <= 5 || beat >= 6)
    const notes = [...straight, 5.3, 5.7].sort((a, b) => a - b).map((beat) => beat * BEAT_MS)
    const unsureAt = (shift: number) => readTake(notes, options({ expectedDelayMs: 0, shift })).unsureBeats
    expect(unsureAt(0)).toEqual([{ bar: 1, beat: 1 }])
    expect(unsureAt(4)).toEqual([{ bar: 1, beat: 2 }])
  })

  test("an unsure beat in an odd meter is counted from its own bar's first beat", () => {
    // 7/8 is 2+2+3 eighths. The second bar starts half a quarter off the quarter pulse of the take.
    const bar = [0, 0.25, 0.5, 0.75, 1, 1.3, 1.7, 2, 2.5, 3]
    const notes = [0, 1, 2, 3, ...bar.map((beat) => 3.5 + beat)].map((beat) => beat * BEAT_MS)
    const reading = readTake(notes, options({ expectedDelayMs: 0, meters: [meter(7, 8)] }))
    expect(reading.unsureBeats).toEqual([{ bar: 1, beat: 1 }])
  })

  test("a shift moves a tuplet as a whole, and mends one heard a 16th late", () => {
    const quintuplet = [0, 0.2, 0.4, 0.6, 0.8, 1, 2, 3].map((beat) => beat * BEAT_MS)
    const read = (lateMs: number, shift: number) =>
      rhythm(
        readTake(
          quintuplet.map((ms) => ms + lateMs),
          options({ expectedDelayMs: 0, shift }),
        ).tex,
      )
    const five = repeat("16[5/4]", 5)
    expect(read(0, 4)).toBe(`4r ${five} 4 4 | 1`)
    expect(read(0, -4)).toBe(`2r. ${five} | 4 4 2`)
    expect(read(SLOT_MS, -1)).toBe(`${five} 4 4 4`)
  })

  test("a note a little before its beat belongs to that beat", () => {
    // Straight eighths at 120 BPM, a few ms early and late.
    const notes = [45, 276, 525, 781, 1038, 1280, 1528, 1787]
    expect(rhythm(readTake(notes, options({ bpm: 120, expectedDelayMs: 30 })).tex)).toBe(repeat("8", 8))
    // The last note, 20 ms early, opens the second bar.
    const quarters = [0, 500, 1000, 1500, 1980]
    expect(rhythm(readTake(quarters, options({ bpm: 120, expectedDelayMs: 0 })).tex)).toBe("4 4 4 4 | 1")
  })

  describe("with a player's timing spread", () => {
    const even = (count: number, perBeat: number) => Array.from({ length: count }, (_, i) => i / perBeat)
    const triplet = [3, 3 + 1 / 3, 3 + 2 / 3]
    // `read` is the least share of takes read right. 1 for the straight ones: rounding to 16ths reads them all.
    for (const { name, beats, bpm, read, want } of [
      { name: "16ths", beats: even(32, 4), bpm: 120, read: 1, want: `${repeat("16", 16)} | ${repeat("16", 16)}` },
      { name: "eighths", beats: even(16, 2), bpm: 160, read: 1, want: `${repeat("8", 8)} | ${repeat("8", 8)}` },
      {
        name: "triplets",
        beats: even(24, 3),
        bpm: 120,
        read: 0.95,
        want: `${repeat("8[3/2]", 12)} | ${repeat("8[3/2]", 12)}`,
      },
      {
        name: "quintuplets",
        beats: even(40, 5),
        bpm: 120,
        read: 0.95,
        want: `${repeat("16[5/4]", 20)} | ${repeat("16[5/4]", 20)}`,
      },
      {
        name: "one triplet among 16ths",
        beats: [...even(12, 4), ...triplet],
        bpm: 100,
        read: 0.95,
        want: `${repeat("16", 12)} ${repeat("8[3/2]", 3)}`,
      },
    ]) {
      test(`${name} at ${bpm} BPM read right with 10 ms of spread, and are seldom flagged`, () => {
        const takes = Array.from({ length: 60 }, (_, seed) => {
          const next = random(seed + 1)
          const notes = beats.map((beat) => (beat * 60_000) / bpm + 30 + 10 * normal(next)).sort((a, b) => a - b)
          return readTake(notes, options({ bpm }))
        })
        const right = takes.filter((take) => rhythm(take.tex) === want)
        expect(right.length).toBeGreaterThanOrEqual(read * takes.length)
        // Seldom: one take in twenty.
        expect(takes.filter((take) => take.unsureBeats.length > 0).length).toBeLessThanOrEqual(takes.length / 20)
      })
    }
  })

  test("any note times fill whole bars, in any meter, at any shift", () => {
    const meters = [meter(4, 4), meter(2, 4), meter(5, 4), meter(7, 8), meter(6, 8), meter(5, 16), meter(15, 16)]
    for (let seed = 1; seed <= 300; seed++) {
      const next = random(seed)
      const pick = <T>(from: ReadonlyArray<T>) => from[Math.floor(next() * from.length)]!
      const bpm = 60 + next() * 160
      // Half the takes are even notes of some tuplet, and half are noise.
      const gap = pick([1 / 4, 1 / 3, 1 / 5, 1 / 6, 4 / 5, 4 / 3]) * (60_000 / bpm)
      const time = pick([(i: number) => i * gap + 15 * normal(next), () => next() * 4000])
      const notes = Array.from({ length: 1 + Math.floor(next() * 20) }, (_, i) => time(i)).sort((a, b) => a - b)
      const { tex } = readTake(notes, {
        bpm,
        meters: [pick(meters), pick(meters)],
        expectedDelayMs: next() * 200 - 50,
        shift: Math.floor(next() * 41) - 20,
      })
      if (tex === null) continue
      const read = readPhrase(tex, null)
      if (!("score" in read)) throw new Error(`seed ${seed}: ${read.problems.map((p) => p.message).join("; ")}`)
      const lengths = read.score.tracks[0]!.staves[0]!.bars.map((bar) =>
        bar.voices[0]!.beats.reduce((sum, beat) => sum + beat.playbackDuration, 0),
      )
      expect(lengths, `seed ${seed}`).toEqual(read.score.masterBars.map((bar) => bar.calculateDuration()))
    }
  })
})

describe("readTake over chosen bars", () => {
  test("writes exactly the bars asked for, silent ones as rests", () => {
    const reading = readTake([2400], options({ expectedDelayMs: 0, barCount: 3 }))

    expect(reading.tex).toBe("\\staff {slash}\n\\ts 4 4 r.1 | C4.1 | r.1")
    expect(reading.beats.length).toBe(12)
  })

  test("reads a beat on the grid it is told to", () => {
    // Beat 2 of bar 1 played as three even notes.
    const triplet = [600, 800, 1000]
    const heard = readTake(triplet, options({ expectedDelayMs: 0 }))
    expect(heard.beats[1]!.grid).toBe("beat-3")

    const told = readTake(triplet, options({ expectedDelayMs: 0, grids: [{ bar: 0, beat: 1, grid: "16ths" }] }))

    expect(told.beats[1]!.grid).toBe("16ths")
    expect(told.tex).not.toContain("tu 3")
  })

  test("counts the told beat from the first written bar when leading bars are silent", () => {
    // Bar 1 is silent, and beat 2 of bar 2 is played as three even notes.
    const triplet = [3000, 3200, 3400]

    const told = readTake(triplet, options({ expectedDelayMs: 0, grids: [{ bar: 0, beat: 1, grid: "16ths" }] }))

    expect(told.beats[1]!.grid).toBe("16ths")
  })
})
