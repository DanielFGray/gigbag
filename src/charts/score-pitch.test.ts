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
    // Harmonics 2 to 8 of the written 40 go; 70 is none of them.
    expect(dropOvertones([40, 52, 59, 64, 68, 70, 71, 74, 76], [40])).toEqual([40, 70])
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

  test("a stationary chord tone cannot also play the other string's bend", () => {
    const alignment = alignTake([0], onsetsOf("(3.3{b 4} 1.2).2"))
    const held = heardNote(0, 60)
    expect(gradePitch(alignment, [held])[0]).toMatchObject({
      verdict: "wrong",
      sounded: [60],
      missing: [58],
      targetReached: false,
    })
    expect(gradePitch(alignment, [heardNote(0, 58), held])[0]).toMatchObject({
      verdict: "right",
      targetReached: false,
    })
    expect(gradePitch(alignment, [heardNote(0, 58, [0, 100, 200]), held])[0]?.targetReached).toBe(true)
  })

  test("a slide back needs a return after the high note, in split notes or one contour", () => {
    const alignment = alignTake([0], onsetsOf("3.3{sl}.4 5.3{sl}.4 3.3.2"))
    const start = heardNote(0, 58)
    const high = heardNote(500, 60)
    for (const notes of [[start, high], [heardNote(0, 58, [0, 0, 100, 200, 200])]]) {
      expect(gradePitch(alignment, notes)[0]).toMatchObject({ targetReached: false, cents: 200 })
    }
    for (const notes of [[start, high, heardNote(1000, 58)], [heardNote(0, 58, [0, 100, 200, 100, 0])]]) {
      expect(gradePitch(alignment, notes)[0]).toMatchObject({ targetReached: true, cents: 0 })
    }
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
    const alignment = alignTake([0, 500], onsets)
    const grade = gradePitch(alignment, [sounding])[1]!
    expect(grade).toMatchObject({ verdict: "right", sounded: [43], missing: [], extra: [] })
    const ended = gradePitch(alignment, [{ ...sounding, durationMs: 500 }])[1]!
    expect(ended).toMatchObject({ verdict: "wrong", missing: [43] })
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
      heardNote(400, 45), // a string ringing in sympathy: no attack, and not on the bend's way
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

  test.each([
    ["one slide", "3.3{sl}.2 5.3.2", [58, 60], 1000],
    ["a slide over a bar line", "r.2 3.3{sl}.2 | 5.3.1", [58, 60], 1000],
    ["a chain of slides", "3.3{sl}.4 5.3{sl}.4 7.3.2", [58, 60, 62], 500],
  ])(
    "the onset a legato slide starts from reports whether every note of it was reached: %s",
    (_, tex, path, stepMs) => {
      const onsets = onsetsOf(tex)
      expect(onsets.map((onset) => onset.pitches)).toEqual([[58]]) // its destinations start no onset
      const from = onsets[0]!.atMs
      const alignment = alignTake([from], onsets)
      // Each note lands a little early, as basic-pitch hears a glide arrive.
      const reached = path.map((pitch, i) => heardNote(from + i * (stepMs - 13), pitch))
      const right = { verdict: "right", sounded: [58], missing: [], extra: [] }
      expect(gradePitch(alignment, reached)[0]).toMatchObject({ ...right, targetReached: true })
      const stopped = gradePitch(alignment, reached.slice(0, -1))[0]!
      expect(stopped).toMatchObject({ ...right, targetReached: false })
      expect(stopped.cents).toBeCloseTo(-200, 5) // one whole tone short of the last note
    },
  )

  test("a slide written past the run's end is not graded: the click stops before it is due", () => {
    const read = readPhrase("\\tempo 120 . r.2 3.3{sl}.2 | 5.3.1", null)
    if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
    const run = scoreOnsets(read.score, { track: 0, bars: { first: 0, last: 0 }, speed: 1 })
    expect(run.map((onset) => onset.durationMs)).toEqual([1000]) // the note rings into bar 2; the run ends at 2000 ms
    const grade = gradePitch(alignTake([1000], run), [heardNote(1000, 58)])[0]!
    expect(grade).toMatchObject({ verdict: "right", sounded: [58], missing: [], extra: [], targetReached: null })
    expect(grade.cents).toBeCloseTo(0, 5)
    // With the run over both bars the slide is due inside it and graded, as "a slide over a bar line" above expects.
  })

  test("a slide a jump plays twice is graded on the pass whose destination is due inside the run", () => {
    const read = readPhrase("\\tempo 120 . \\jump fine r.2 3.3{sl}.2 | 5.3.1 | \\jump dacapoalfine 0.6.1", null)
    if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
    const onsets = scoreOnsets(read.score, { track: 0, speed: 1 }) // plays bars 0 1 2 0, the written slide with them
    expect(onsets.map((onset) => onset.atMs)).toEqual([1000, 4000, 7000])
    // Each take holds the start pitch, so the slide's target is never reached.
    const hold = [heardNote(1000, 58), heardNote(7000, 58)]
    const grades = gradePitch(alignTake([1000, 7000], onsets), hold)
    expect(grades[0]).toMatchObject({ verdict: "right", targetReached: false }) // the pass at 1000 ms slides into bar 2, inside the run
    expect(grades[2]).toMatchObject({ verdict: "right", targetReached: null }) // the pass at 7000 ms is cut by the run's end
  })

  test("a glide past the run's end does not decide a sibling glide's grade", () => {
    const read = readPhrase("\\tempo 120 . (3.3{b 4} 0.5{sl}).4 | (5.3 3.5).4", null)
    if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
    const run = scoreOnsets(read.score, { track: 0, bars: { first: 0, last: 0 }, speed: 1 })
    expect(run[0]!.pitches).toEqual([45, 58]) // the slide's destination C3 starts no onset and is due past the run
    const bend = [heardNote(0, 58), heardNote(0, 45)]
    const reached = [...bend, heardNote(200, 60)]
    expect(gradePitch(alignTake([0], run), reached)[0]).toMatchObject({ verdict: "right", targetReached: true })
    expect(gradePitch(alignTake([0], run), bend)[0]).toMatchObject({ targetReached: false })
  })

  test("a legato slide's landing that the listener took for an extra attack still reaches the target", () => {
    const alignment = alignTake([0, 990], onsetsOf("3.3{sl}.2 5.3.2"))
    expect(alignment.extra).toEqual([990])
    const grade = gradePitch(alignment, [heardNote(0, 58), heardNote(987, 60)])[0]
    expect(grade).toMatchObject({ verdict: "right", extra: [], targetReached: true })
  })

  test("a legato slide from a grace note is right when only its destination is long enough to hear", () => {
    const onsets = onsetsOf("0.6.4 3.3{gr sl}.16 5.3.4")
    const grade = gradePitch(alignTake([0, 437], onsets), [heardNote(0, 40), heardNote(464, 60)])[1]!
    expect(grade).toMatchObject({ verdict: "right", sounded: [58], missing: [], extra: [], targetReached: true })

    // From a full note, the destination alone is a slide played without its start.
    const straight = gradePitch(alignTake([0], onsetsOf("3.3{sl}.2 5.3.2")), [heardNote(0, 60)])[0]!
    expect(straight).toMatchObject({ verdict: "wrong", missing: [58], extra: [], targetReached: true })
  })

  test("a slide that lands as another string is picked belongs to the slide, not to that string's onset", () => {
    const onsets = onsetsOf("3.3{sl}.4 (5.3 3.4).4") // A#3 slides to C4 as F3 is picked
    expect(onsets.map((onset) => onset.pitches)).toEqual([[58], [53]])
    const notes = [heardNote(0, 58), heardNote(500, 53), heardNote(500, 60), heardNote(500, 79)] // 79: C4's overtone, not F3's
    const [slide, picked] = gradePitch(alignTake([0, 500], onsets), notes)
    expect(slide).toMatchObject({ verdict: "right", targetReached: true })
    expect(picked).toMatchObject({ verdict: "right", sounded: [53], extra: [] })
  })

  test("a bend written on a tied note is graded with the onset it is tied from", () => {
    const onsets = onsetsOf("3.3.4 -.3{b 4}.4")
    expect(onsets.map((onset) => onset.pitches)).toEqual([[58]])
    const alignment = alignTake([0], onsets)
    expect(gradePitch(alignment, [heardNote(0, 58), heardNote(600, 60)])[0]).toMatchObject({ targetReached: true })
    expect(gradePitch(alignment, [heardNote(0, 58)])[0]).toMatchObject({ targetReached: false })
  })

  test("a slide in's moving pitches on its approach side are not wrong notes", () => {
    const extraOf = (slideIn: string, moving: number) => {
      const alignment = alignTake([0, 500], onsetsOf(`0.6.4 7.3{${slideIn}}.2`)) // D4, 62
      const notes = [heardNote(0, 40), heardNote(580, moving), heardNote(720, 62)]
      return gradePitch(alignment, notes)[1]
    }
    expect(extraOf("sib", 61)).toMatchObject({ verdict: "right", extra: [], targetReached: true })
    expect(extraOf("sib", 63)).toMatchObject({ verdict: "wrong", extra: [63], targetReached: true })
    expect(extraOf("sia", 63)).toMatchObject({ verdict: "right", extra: [], targetReached: true })
    expect(extraOf("sia", 61)).toMatchObject({ verdict: "wrong", extra: [61], targetReached: true })
    // A fifth below is another note, not the approach.
    expect(extraOf("sib", 55)).toMatchObject({ verdict: "wrong", extra: [55] })
  })

  test("a bend does not take a note at its target that belongs to another attack or starts after its sound", () => {
    const missed = { verdict: "right", targetReached: false }
    const picked = alignTake([0, 450], onsetsOf("3.3{b 4}.4 5.3.4"))
    const [bend, next] = gradePitch(picked, [heardNote(0, 58), heardNote(450, 60)])
    expect(bend).toMatchObject(missed)
    expect(next).toMatchObject({ verdict: "right", sounded: [60] })

    // The wrong note C4, played for the open E, is that onset's mistake.
    const slip = alignTake([0, 450], onsetsOf("3.3{b 4}.4 0.6.4"))
    const [unbent, wrong] = gradePitch(slip, [heardNote(0, 58), heardNote(440, 60)])
    expect(unbent).toMatchObject(missed)
    expect(wrong).toMatchObject({ verdict: "wrong", missing: [40], extra: [60] })

    // The bend sounds on under a C4 another voice picks.
    const voices = onsetsOf("\\voice 3.3{b 4}.1 \\voice r.2 1.2.2")
    expect(voices.map((onset) => onset.pitches)).toEqual([[58], [60]])
    const [held, other] = gradePitch(alignTake([0, 1000], voices), [heardNote(0, 58), heardNote(1000, 60)])
    expect(held).toMatchObject(missed)
    expect(other).toMatchObject({ verdict: "right", sounded: [60] })

    // Nor one that an earlier bend reached.
    const twice = alignTake([0, 500], onsetsOf("3.3{b 4}.4 3.3{b 4}.4"))
    const bends = gradePitch(twice, [heardNote(0, 58), heardNote(200, 60), heardNote(500, 58)])
    expect(bends.map((grade) => grade?.targetReached)).toEqual([true, false])

    const later = alignTake([0], onsetsOf("3.3{b 4}.4 r.4 r.2"))
    expect(gradePitch(later, [heardNote(0, 58), heardNote(1500, 60)])[0]).toMatchObject(missed)
  })

  test("a bend that reaches its target just before the next attack is not that attack's wrong note", () => {
    const alignment = alignTake([0, 250], onsetsOf("3.3{b 4}.8 0.6.8"))
    const [bend, next] = gradePitch(alignment, [heardNote(0, 58), heardNote(150, 60), heardNote(250, 40)])
    expect(bend).toMatchObject({ verdict: "right", targetReached: true })
    expect(next).toMatchObject({ verdict: "right", sounded: [40], extra: [] })
  })

  describe("a legato onset the listener did not hear", () => {
    const hammered = (...heard: ReadonlyArray<PitchNote>) => {
      const alignment = alignTake([0], onsetsOf("3.3{h}.2 5.3.2")) // A#3, then C4 due at 1000 ms
      expect(alignment.onsets[1]!.status).toBe("not heard")
      return gradePitch(alignment, [heardNote(0, 58), ...heard])[1]
    }

    test("is graded from the note transcribed where it was due", () => {
      expect(hammered(heardNote(987, 60))).toMatchObject({ verdict: "right", sounded: [60], targetReached: null })
      expect(hammered(heardNote(987, 61))).toMatchObject({ verdict: "wrong", missing: [60], extra: [61] })
    })

    test("has no grade when nothing but an overtone was transcribed there", () => {
      expect(hammered()).toBeNull()
      expect(hammered(heardNote(987, 72))).toBeNull()
      expect(hammered(heardNote(1300, 61))).toBeNull()
    })

    test("reports a slide's target", () => {
      const alignment = alignTake([0], onsetsOf("3.3{ss}.2 5.3.2"))
      const slid = (pitch: number) => gradePitch(alignment, [heardNote(0, 58), heardNote(987, pitch)])[1]
      expect(slid(60)).toMatchObject({ verdict: "right", targetReached: true })
      expect(slid(59)).toMatchObject({ verdict: "wrong", missing: [60], extra: [], targetReached: false })
    })

    test("is looked for on the student's own pulse", () => {
      const onsets = onsetsOf("0.6.4 0.6.4 3.3{h}.4 5.3.4 | 0.6.4 0.6.4 0.6.2")
      const lateMs = 150 // more than a note may be from its attack
      const played = onsets.filter((_, i) => i !== 3).map((onset) => onset.atMs + lateMs)
      const alignment = alignTake(played, onsets)
      expect(alignment.onsets[3]!.status).toBe("not heard")
      const notes = onsets.map((onset) => heardNote(onset.atMs + lateMs, onset.pitches[0]!))
      expect(gradePitch(alignment, notes)[3]).toMatchObject({ verdict: "right", sounded: [60] })
    })

    test("keeps its note from the attack after it", () => {
      const alignment = alignTake([0, 250], onsetsOf("3.3{h}.16 5.3.16 3.3.8")) // C4 due at 125 ms
      const [, hammer, next] = gradePitch(alignment, [heardNote(0, 58), heardNote(160, 60), heardNote(250, 58)])
      expect(hammer).toMatchObject({ verdict: "right", sounded: [60], extra: [] })
      expect(next).toMatchObject({ verdict: "right", sounded: [58], extra: [] })
    })
  })

  test("a missed onset has no pitch grade", () => {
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

  test.each([
    ["0.6.2", "2.4.2", 52],
    ["(3.3{b 4} 1.2).2", "1.2.2", 60],
  ])("an exact note beats %s with a missing fundamental or bending string", (partial, exact, pitch) => {
    const played = attachPitches([500], [heardNote(500, pitch)])
    for (const tex of [partial + " " + exact, exact + " " + partial]) {
      const alignment = alignTake(played, onsetsOf(tex))
      expect(alignment.onsets.find((onset) => onset.status === "played")?.written.pitches).toEqual([pitch])
    }
  })

  test("a chord with a note not heard costs more to match than the note that was", () => {
    // One E2 halfway between the two onsets, so only the missing B2 tells them apart, in either order.
    const singleFirst = alignTake([{ atMs: 500, pitches: [40] }], onsetsOf("0.6.2 (0.6 2.5).2"))
    expect(singleFirst.onsets.map((onset) => onset.status)).toEqual(["played", "missed"])

    const chordFirst = alignTake([{ atMs: 500, pitches: [40] }], onsetsOf("(0.6 2.5).2 0.6.2"))
    expect(chordFirst.onsets.map((onset) => onset.status)).toEqual(["missed", "played"])
  })

  test("a slide's moving pitch costs a match nothing", () => {
    // C4 on the way to a D4, halfway between a slid and a plain D4, in either order.
    const heard = [{ atMs: 500, pitches: [60, 62] }]
    const statuses = (tex: string) => alignTake(heard, onsetsOf(tex)).onsets.map((onset) => onset.status)
    expect(statuses("7.3{sib}.2 7.3.2")).toEqual(["played", "missed"])
    expect(statuses("7.3.2 7.3{sib}.2")).toEqual(["missed", "played"])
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
