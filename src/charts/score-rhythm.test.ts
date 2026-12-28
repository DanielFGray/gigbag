import { describe, expect, test } from "bun:test"
import { readPhrase } from "./phrase.ts"
import { scoreOnsets } from "./score-onsets.ts"
import { rhythmLabels } from "./score-rhythm.ts"

function scoreOf(tex: string) {
  const read = readPhrase(tex, null)
  if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
  return read.score
}

/** Each onset's labels, from the whole score. */
const labelsOf = (tex: string) => {
  const score = scoreOf(tex)
  const onsets = scoreOnsets(score, { track: 0, bars: { first: 0, last: score.masterBars.length - 1 }, speed: 1 })
  if (onsets.length === 0) throw new Error("the score has no onsets")
  return rhythmLabels(onsets)
}

const placesOf = (tex: string) => labelsOf(tex).map((label) => label.place)
const tagsOf = (tex: string) => labelsOf(tex).map((label) => label.tags)
const cellsOf = (tex: string) => labelsOf(tex).map((label) => label.cell)

describe("rhythmLabels", () => {
  // At 120 BPM a quarter is 500 ms; a beat unit in 4/4 is 960 ticks.
  test("the straight sixteenth grid of 4/4 reads 1 e & a, even throughout", () => {
    const tex = `\\tempo 120 . ${"0.6.16 ".repeat(15)}0.6.16`
    expect(placesOf(tex)).toEqual([
      "on the beat",
      "16th e",
      "offbeat 8th",
      "16th a",
      "on the beat",
      "16th e",
      "offbeat 8th",
      "16th a",
      "on the beat",
      "16th e",
      "offbeat 8th",
      "16th a",
      "on the beat",
      "16th e",
      "offbeat 8th",
      "16th a",
    ])
    expect(cellsOf(tex)).toEqual([null, ...Array(14).fill("even"), null])
    expect(tagsOf(tex)).toEqual([["first note of a run"], ...Array(15).fill([])])
  })

  test("eighth triplets after a quarter: the second and third notes sit at the triplet positions", () => {
    const tex = "\\tempo 120 . 0.6.4 0.6.8{tu 3} 0.6.8{tu 3} 0.6.8{tu 3} 0.6.4"
    expect(placesOf(tex)).toEqual(["on the beat", "on the beat", "triplet 2nd", "triplet 3rd", "on the beat"])
    expect(cellsOf(tex)).toEqual([null, "long-short", "even", "even", null])
    expect(tagsOf(tex)).toEqual([["first note of a run"], [], [], [], []])
  })

  test("three quarter-note triplets read on the beat, triplet 3rd, triplet 2nd", () => {
    const tex = "\\tempo 120 . 0.6.4{tu 3} 0.6.4{tu 3} 0.6.4{tu 3} 0.6.4"
    expect(placesOf(tex)).toEqual(["on the beat", "triplet 3rd", "triplet 2nd", "on the beat"])
    expect(cellsOf(tex)).toEqual([null, "even", "even", null])
  })

  test("6/8 counts dotted beats: the second and third eighths of each are the triplet positions", () => {
    const tex = "\\tempo 120 \\ts 6 8 0.6.8 0.6.8 0.6.8 0.6.8 0.6.8 0.6.8"
    expect(placesOf(tex)).toEqual([
      "on the beat",
      "triplet 2nd",
      "triplet 3rd",
      "on the beat",
      "triplet 2nd",
      "triplet 3rd",
    ])
    expect(cellsOf(tex)).toEqual([null, ...Array(4).fill("even"), null])
    expect(tagsOf(tex)).toEqual([["first note of a run"], ...Array(5).fill([])])
  })

  test("a dotted figure reads long-short at each short note", () => {
    // Two dotted-eighth + sixteenth figures, then quarters.
    const tex = "\\tempo 120 . 0.6.8{d} 0.6.16 0.6.8{d} 0.6.16 0.6.4 0.6.4"
    expect(placesOf(tex)).toEqual(["on the beat", "16th a", "on the beat", "16th a", "on the beat", "on the beat"])
    expect(cellsOf(tex)).toEqual([null, "long-short", "short-long", "long-short", "short-long", null])
    expect(tagsOf(tex)).toEqual([["first note of a run"], ...Array(5).fill([])])
  })

  test("an off-beat whose next beat is empty is syncopated", () => {
    // The last quarter spills into a second bar, which alphaTex writes itself.
    const tex = "\\tempo 120 . 0.6.4 r.8 0.6.8 r.4 0.6.4 0.6.4"
    expect(placesOf(tex)).toEqual(["on the beat", "offbeat 8th", "on the beat", "on the beat"])
    // The off-beat follows a rest, as does the quarter after the second rest.
    expect(tagsOf(tex)).toEqual([["first note of a run"], ["after a rest", "syncopated"], ["after a rest"], []])
    expect(cellsOf(tex)).toEqual([null, "even", "long-short", null])
  })

  test("an off-beat that resolves on the next beat is not syncopated", () => {
    const tex = "\\tempo 120 . r.8 0.6.8 0.6.4 0.6.4 0.6.4"
    expect(placesOf(tex)).toEqual(["offbeat 8th", "on the beat", "on the beat", "on the beat"])
    // The run's first note also reads the written rest before it.
    expect(tagsOf(tex)).toEqual([["after a rest", "first note of a run"], [], [], []])
  })

  test("a note after a rest is tagged after a rest", () => {
    const tex = "\\tempo 120 . 0.6.4 r.4 0.6.4 0.6.4"
    expect(tagsOf(tex)).toEqual([["first note of a run"], ["after a rest"], []])
  })

  test("a note after a tie is tagged after a tie, but the tag reads the immediately previous beat", () => {
    const tex = "\\tempo 120 . 0.6.4 (0.6{t}).4 0.6.4 0.6.4"
    expect(tagsOf(tex)).toEqual([["first note of a run"], ["after a tie"], []])
    // The tie is followed by a rest, so the next attack reads after a rest, not after a tie.
    const withRest = "\\tempo 120 . 0.6.4 (0.6{t}).4 r.4 0.6.4"
    expect(tagsOf(withRest)).toEqual([["first note of a run"], ["after a rest"]])
  })

  test("a note whose previous written note spans more than a beat is tagged after a long note", () => {
    const half = "\\tempo 120 . 0.6.2 0.6.4 0.6.4 0.6.4"
    expect(tagsOf(half)).toEqual([["first note of a run"], ["after a long note"], [], []])
    // A dotted quarter is longer than the beat unit too; a plain quarter is not.
    const dotted = "\\tempo 120 . 0.6.4{d} 0.6.8 0.6.4 0.6.4"
    expect(tagsOf(dotted)).toEqual([["first note of a run"], ["after a long note"], [], []])
    expect(placesOf(dotted)).toEqual(["on the beat", "offbeat 8th", "on the beat", "on the beat"])
  })

  test("a pick-up sits where the full bar it stands for puts it, like the click counts it", () => {
    const eighth = labelsOf("\\tempo 120 \\ac . 0.6.8 | 0.6.4 0.6.4 0.6.4 0.6.4")
    expect(eighth.map((label) => label.place)).toEqual([
      "offbeat 8th",
      "on the beat",
      "on the beat",
      "on the beat",
      "on the beat",
    ])
    const quarter = labelsOf("\\tempo 120 \\ac . 0.6.4 | 0.6.4 0.6.4 0.6.4 0.6.4")
    expect(quarter.map((label) => label.place)).toEqual(Array(5).fill("on the beat"))
    const sixteenth = labelsOf("\\tempo 120 \\ac . 0.6.16 | 0.6.4 0.6.4 0.6.4 0.6.4")
    expect(sixteenth.map((label) => label.place)).toEqual([
      "16th a",
      "on the beat",
      "on the beat",
      "on the beat",
      "on the beat",
    ])
  })

  test("a division the beat's straight and triplet grids do not name reads other tuplet", () => {
    const tex = "\\tempo 120 . 0.6.16{tu 5} 0.6.16{tu 5} 0.6.16{tu 5} 0.6.16{tu 5} 0.6.16{tu 5} 0.6.4 0.6.4 0.6.4"
    expect(placesOf(tex)).toEqual([
      "on the beat",
      "other tuplet",
      "other tuplet",
      "other tuplet",
      "other tuplet",
      "on the beat",
      "on the beat",
      "on the beat",
    ])
    expect(cellsOf(tex)).toEqual([null, "even", "even", "even", "even", "short-long", "even", null])
  })

  test("several tags collect on one onset", () => {
    // In 6/8: eighth, eighth rest, eighth, then eighth rests to the bar's end,
    // then a bar of eighths. The second onset follows a rest, is off-beat with
    // its next dotted beat empty, and its gaps are uneven on the triplet grid.
    // The next bar's first eighth follows the final rest.
    const tex = "\\tempo 120 \\ts 6 8 0.6.8 r.8 0.6.8 r.8 r.8 r.8 | 0.6.8 0.6.8 0.6.8 0.6.8 0.6.8 0.6.8"
    expect(tagsOf(tex)).toEqual([
      ["first note of a run"],
      ["after a rest", "syncopated"],
      ["after a rest"],
      [],
      [],
      [],
      [],
      [],
    ])
    expect(placesOf(tex)).toEqual([
      "on the beat",
      "triplet 3rd",
      "on the beat",
      "triplet 2nd",
      "triplet 3rd",
      "on the beat",
      "triplet 2nd",
      "triplet 3rd",
    ])
    expect(cellsOf(tex)).toEqual([null, "triplet feel", "long-short", "even", "even", "even", "even", null])
  })

  test("the tags read only the beats that attack: a beat another voice sounds through starts nothing", () => {
    // Voice 1 plays quarters; voice 2 rests a beat, sounds a half note over
    // beats 2 and 3, then rests. The half note's sounding through beat 3 must
    // not give beat 3's onset voice 2's rest before it.
    const tex = "\\tempo 120 . \\voice 0.6.4 0.6.4 0.6.4 0.6.4 \\voice r.4 0.5.2 r.2"
    expect(tagsOf(tex)).toEqual([["first note of a run"], ["after a rest"], [], []])
    expect(placesOf(tex)).toEqual(Array(4).fill("on the beat"))
    expect(cellsOf(tex)).toEqual([null, "even", "even", null])
  })
})
