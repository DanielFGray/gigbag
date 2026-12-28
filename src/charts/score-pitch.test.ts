import { describe, expect, test } from "bun:test"
import type { PitchNote } from "./pitch-notes.ts"
import { readPhrase } from "./phrase.ts"
import { alignTake } from "./score-align.ts"
import { scoreOnsets } from "./score-onsets.ts"
import { attachPitches, dropOvertones, gradePitch } from "./score-pitch.ts"

function onsetsOf(tex: string) {
  const read = readPhrase(`\\tempo 120 . ${tex}`, null)
  if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
  return scoreOnsets(read.score, { track: 0, bars: { first: 0, last: read.score.masterBars.length - 1 }, speed: 1 })
}

function heardNote(atMs: number, pitch: number, contourCents: ReadonlyArray<number> = [0]): PitchNote {
  return { atMs, durationMs: 400, pitch, amplitude: 0.8, contourCents }
}

describe("gradePitch", () => {
  test("a right pitch reports its cents sharp and its vibrato width", () => {
    const onsets = onsetsOf("0.6.4")
    const alignment = alignTake([10], onsets)
    const wave = [25, -25, -25, 25]
    const contour = [0, 0, 0, ...Array.from({ length: 20 }, (_, i) => wave[i % 4]!), 0, 0]
    const grade = gradePitch(alignment, [heardNote(10, 40, contour)])[0]!
    expect(grade).toMatchObject({ verdict: "right", sounded: [40], missing: [], extra: [], targetReached: null })
    expect(grade.cents).toBeCloseTo(0, 5)
    expect(grade.vibratoCents).toBeCloseTo(50, 5)

    const sharp = gradePitch(alignment, [heardNote(10, 40, Array(20).fill(20))])[0]!
    expect(sharp.cents).toBeCloseTo(20, 5)
    expect(sharp.vibratoCents).toBeCloseTo(0, 5)
  })

  test("a wrong pitch is wrong and names the missing and extra pitches", () => {
    const onsets = onsetsOf("0.6.4")
    const grade = gradePitch(alignTake([0], onsets), [heardNote(0, 41)])[0]!
    expect(grade).toEqual({
      verdict: "wrong",
      sounded: [],
      missing: [40],
      extra: [41],
      cents: null,
      vibratoCents: null,
      targetReached: null,
    })
  })

  test("a chord names which written notes sounded and drops basic-pitch's overtone notes", () => {
    const onsets = onsetsOf("(0.6 2.5 2.4).4")
    const notes = [
      heardNote(5, 40),
      heardNote(5, 47),
      heardNote(8, 52),
      heardNote(5, 68), // 40 + 28
      heardNote(5, 59), // 40 + 19
      heardNote(5, 64), // 52 + 12
    ]
    expect(gradePitch(alignTake([0], onsets), notes)[0]).toMatchObject({
      verdict: "right",
      sounded: [40, 47, 52],
      missing: [],
      extra: [],
    })
    const partial = [...notes.slice(0, 2), heardNote(5, 60)]
    expect(gradePitch(alignTake([0], onsets), partial)[0]).toMatchObject({
      verdict: "wrong",
      sounded: [40, 47],
      missing: [52],
      extra: [60],
    })
  })

  test("only overtones of the written note leave it missing", () => {
    const onsets = onsetsOf("0.6.4")
    const notes = [52, 59, 64, 68].map((pitch) => heardNote(0, pitch))
    expect(gradePitch(alignTake([0], onsets), notes)[0]).toMatchObject({
      verdict: "wrong",
      sounded: [],
      missing: [40],
      extra: [],
    })
    expect(dropOvertones([40, 52, 59, 64, 68, 70], [40])).toEqual([40, 70])
  })

  test("a written bend reports whether its target was reached and the cents from the target", () => {
    const onsets = onsetsOf("3.3{b 4}.2") // Bb3, bent up 2 semitones to C4
    expect(onsets[0]!.pitches).toEqual([58])
    const reached = gradePitch(alignTake([0], onsets), [heardNote(0, 60)])[0]!
    expect(reached).toMatchObject({ verdict: "right", sounded: [58], missing: [], extra: [], targetReached: true })
    expect(reached.cents).toBeCloseTo(0, 5)

    const missed = gradePitch(alignTake([0], onsets), [heardNote(0, 58)])[0]!
    expect(missed).toMatchObject({ verdict: "right", sounded: [58], missing: [], extra: [], targetReached: false })
    expect(missed.cents).toBeCloseTo(-200, 5)
  })

  test("a written slide destination reaches its target and its moving pitches are not wrong notes", () => {
    const onsets = onsetsOf("3.3{ss}.4 5.3.4")
    expect(onsets.map((onset) => onset.pitches)).toEqual([[58], [60]])
    const notes = [heardNote(0, 58), { ...heardNote(390, 59), durationMs: 150 }, heardNote(600, 60)]
    const grade = gradePitch(alignTake([0, 500], onsets), notes)[1]!
    expect(grade).toMatchObject({ verdict: "right", sounded: [60], missing: [], extra: [], targetReached: true })
    expect(grade.cents).toBeCloseTo(0, 5)

    const stuck = gradePitch(alignTake([0, 500], onsets), [{ ...heardNote(0, 58), durationMs: 1000 }])[1]!
    expect(stuck).toMatchObject({ verdict: "wrong", sounded: [], missing: [60], extra: [], targetReached: false })
  })

  test("a legato destination with no note starting at it is heard from a note sounding through it", () => {
    const onsets = onsetsOf("0.6.4 3.6.4") // E2 at 0 ms, G2 at 500 ms
    const sounding: PitchNote = { atMs: 0, durationMs: 1000, pitch: 43, amplitude: 0.8, contourCents: [0] }
    const grade = gradePitch(alignTake([0, 500], onsets), [sounding])[1]!
    expect(grade).toMatchObject({ verdict: "right", sounded: [43], missing: [], extra: [] })
  })

  test("a grace note and its beat share a played note, and neither counts the other's pitch as extra", () => {
    const onsets = onsetsOf("0.6.4 2.5{gr}.16 2.4.4 0.6.4") // the grace B2 just before the E3 beat at 500 ms
    const notes = [heardNote(0, 40), heardNote(480, 47), heardNote(500, 52), heardNote(1000, 40)]
    const [, grace, beat] = gradePitch(alignTake([0, 500, 1000], onsets), notes)
    expect(grace).toMatchObject({ verdict: "right", sounded: [47], missing: [], extra: [] })
    expect(beat).toMatchObject({ verdict: "right", sounded: [52], missing: [], extra: [] })
  })

  test("a slide's target counts when its note starts after the onset window", () => {
    const slideIn = onsetsOf("0.6.4 7.3{sib}.2 0.6.4") // D4 slid into at 500 ms
    const late = [heardNote(0, 40), { ...heardNote(662, 62), durationMs: 789 }, heardNote(1500, 40)]
    const grade = gradePitch(alignTake([0, 500, 1500], slideIn), late)[1]!
    expect(grade).toMatchObject({ verdict: "right", sounded: [62], missing: [], targetReached: true })

    // A moving pitch heard at the onset does not hide the target that follows it.
    const legato = onsetsOf("3.3{ss}.4 5.3.4")
    const gliding = [heardNote(0, 58), { ...heardNote(500, 59), durationMs: 150 }, heardNote(662, 60)]
    const destination = gradePitch(alignTake([0, 500], legato), gliding)[1]!
    expect(destination).toMatchObject({ verdict: "right", sounded: [60], extra: [], targetReached: true })

    // Without a written slide a note that late is not this onset's.
    const picked = onsetsOf("0.6.4 7.3.2")
    const unslid = gradePitch(alignTake([0, 500], picked), [heardNote(0, 40), heardNote(662, 62)])[1]!
    expect(unslid).toMatchObject({ verdict: "wrong", sounded: [], missing: [62] })
  })

  test("a bend's target counts when it is heard as a note of its own after the onset window", () => {
    const onsets = onsetsOf("3.3{b 4}.2") // A#3 bent up a whole tone
    const split = [
      { ...heardNote(0, 58), durationMs: 300 },
      { ...heardNote(300, 60), durationMs: 300 },
    ]
    const grade = gradePitch(alignTake([0], onsets), split)[0]!
    expect(grade).toMatchObject({ verdict: "right", sounded: [58], extra: [], targetReached: true })
    expect(grade.cents).toBeCloseTo(0, 5)
  })

  test("a separate attack the alignment found extra is not a wrong note of the onset beside it", () => {
    const notes = [heardNote(0, 40), heardNote(100, 41)]
    const alignment = alignTake(attachPitches([0, 100], notes), onsetsOf("0.6.4"))
    expect(alignment.extra).toEqual([100])
    expect(gradePitch(alignment, notes)[0]).toMatchObject({ verdict: "right", sounded: [40], extra: [] })
  })

  test("an unplayed onset has no pitch grade", () => {
    const onsets = onsetsOf("0.6.4 0.6.4")
    const grades = gradePitch(alignTake([0], onsets), [heardNote(0, 40)])
    expect(grades).toHaveLength(2)
    expect(grades[0]).not.toBeNull()
    expect(grades[1]).toBeNull()
  })
})

describe("pitch evidence in alignTake", () => {
  test("a heard pitch settles which of two equally timed onsets was missed", () => {
    const onsets = onsetsOf("0.6.2 3.6.2") // E2 at 0 ms, G2 at 1000 ms
    const withG = alignTake(attachPitches([500], [heardNote(500, 43)]), onsets)
    expect(withG.onsets.map((onset) => onset.status)).toEqual(["missed", "played"])
    expect(withG.onsets[1]!.playedMs).toBe(500)

    const withE = alignTake(attachPitches([500], [heardNote(500, 40)]), onsets)
    expect(withE.onsets.map((onset) => onset.status)).toEqual(["played", "missed"])
  })

  test("a chord with a note not heard costs more to match than the note that was", () => {
    // One E2 halfway between the two onsets, so only the missing B2 tells them apart, in either order.
    const singleFirst = alignTake([{ atMs: 500, pitches: [40] }], onsetsOf("0.6.2 (0.6 2.5).2"))
    expect(singleFirst.onsets.map((onset) => onset.status)).toEqual(["played", "missed"])

    const chordFirst = alignTake([{ atMs: 500, pitches: [40] }], onsetsOf("(0.6 2.5).2 0.6.2"))
    expect(chordFirst.onsets.map((onset) => onset.status)).toEqual(["missed", "played"])
  })

  test("attachPitches ties a note to the nearest of played notes closer together than its window", () => {
    const played = attachPitches([0, 100], [heardNote(0, 40), heardNote(100, 41)])
    expect(played).toEqual([
      { atMs: 0, pitches: [40] },
      { atMs: 100, pitches: [41] },
    ])
  })

  test("attachPitches ties a chord and its overtones to the played note they start at", () => {
    const played = attachPitches(
      [0, 500],
      [
        heardNote(12, 40),
        heardNote(12, 47),
        heardNote(12, 52),
        heardNote(512, 43),
        heardNote(300, 66), // too far from either played note
      ],
    )
    expect(played).toEqual([
      { atMs: 0, pitches: [40, 47, 52] },
      { atMs: 500, pitches: [43] },
    ])
  })
})
