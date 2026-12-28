import { describe, expect, test } from "bun:test"
import { Listener } from "../click/listener.ts"
import { mix, noise, pluck, SAMPLE_RATE } from "../click/synth.ts"
import { readPhrase } from "./phrase.ts"
import { alignTake } from "./score-align.ts"
import { scoreOnsets } from "./score-onsets.ts"

/** The onsets of every bar of `tex` at 120 BPM: a beat is 500 ms, a 4/4 bar 2000 ms. */
function onsetsOf(tex: string) {
  const read = readPhrase(`\\tempo 120 . ${tex}`, null)
  if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
  return scoreOnsets(read.score, { track: 0, bars: { first: 0, last: read.score.masterBars.length - 1 }, speed: 1 })
}

const QUARTERS = "0.6.4 0.6.4 0.6.4 0.6.4"
// Bars of different rhythms, so that timing alone shows which bar is being played.
const A = "0.6.4 0.6.8 0.6.8 0.6.4 0.6.4" // 0 500 750 1000 1500
const B = "0.6.8 0.6.8 0.6.4 0.6.8 0.6.8 0.6.4" // 0 250 500 1000 1250 1500
const C = "0.6.4 0.6.4 0.6.8 0.6.8 0.6.4" // 0 500 1000 1250 1500
const D = "0.6.4{d} 0.6.8 0.6.4 0.6.8 0.6.8" // 0 750 1000 1500 1750

/** A played take: each onset at its written time plus `shiftMs(its time, its index)`. */
const playing = (onsets: ReturnType<typeof onsetsOf>, shiftMs: (atMs: number, i: number) => number) =>
  onsets.map((onset, i) => onset.atMs + shiftMs(onset.atMs, i))

const rounded = (values: ReadonlyArray<number | null>) => values.map((v) => (v === null ? null : Math.round(v)))
const statuses = (take: ReturnType<typeof alignTake>) => take.onsets.map((o) => o.status)
const offsets = (take: ReturnType<typeof alignTake>) => rounded(take.onsets.map((o) => o.offsetMs))
const drifts = (take: ReturnType<typeof alignTake>) => rounded(take.onsets.map((o) => o.driftMs))
const placements = (take: ReturnType<typeof alignTake>) => rounded(take.onsets.map((o) => o.placementMs))

describe("alignTake", () => {
  test("a steady take: every onset is played, and the jitter is placement", () => {
    const onsets = onsetsOf(`${QUARTERS} | ${QUARTERS}`)
    const jitter = [-8, 3, 0, 12, -5, 6, -2, 4]
    const take = alignTake(
      playing(onsets, (_, i) => jitter[i]!),
      onsets,
    )
    expect(statuses(take)).toEqual(Array(8).fill("played"))
    expect(offsets(take)).toEqual(jitter)
    expect(take.onsets.map((o) => o.playedMs! - o.written.atMs)).toEqual(jitter)
    for (const onset of take.onsets) {
      expect(Math.abs(onset.driftMs)).toBeLessThan(5)
      expect(onset.placementMs).toBeCloseTo(onset.offsetMs! - onset.driftMs)
    }
    expect(take.extra).toEqual([])
    expect(take.onsets.map((o) => o.gapMs)).toEqual([...Array<number>(7).fill(500), Infinity])
    expect(take.onsets[0]!.written).toBe(onsets[0]!)
  })

  test("a constant half-beat slip is drift, not missed notes", () => {
    const onsets = onsetsOf(`${QUARTERS} | ${QUARTERS}`)
    const take = alignTake(
      playing(onsets, () => 250),
      onsets,
    )
    expect(statuses(take)).toEqual(Array(8).fill("played"))
    expect(drifts(take)).toEqual(Array(8).fill(250))
    expect(placements(take)).toEqual(Array(8).fill(0))
    expect(take.extra).toEqual([])
  })

  test("a skipped beat reads as missed notes, then a drift change", () => {
    const onsets = onsetsOf(`${A} | ${B} | ${C} | ${D}`)
    // Beat 2 of bar 2 (one quarter, onset 7) is left out, and the rest follows a beat early.
    const played = playing(onsets, (at) => (at > 2500 ? -500 : 0)).filter((_, i) => i !== 7)
    const take = alignTake(played, onsets)
    // The note at 2500 ms is onset 7 on time or onset 8 a beat early: timing cannot tell which.
    const missed = statuses(take).indexOf("missed")
    expect([7, 8]).toContain(missed)
    expect(statuses(take)).toEqual(onsets.map((_, i) => (i === missed ? "missed" : "played")))
    expect(take.extra).toEqual([])
    take.onsets.forEach((onset, i) => {
      if (i === missed) return
      expect(onset.driftMs).toBeCloseTo(i < missed ? 0 : -500)
      expect(onset.placementMs).toBeCloseTo(0)
    })
  })

  test("a hesitation before an offbeat changes the drift from that offbeat on, and a later drag only its own bar", () => {
    const onsets = onsetsOf([A, B, A, A].join(" | "))
    // The student stalls for 300 ms before the "and" of beat 3 in bar 2 (3250 ms), and drags bar 4.
    const late = (at: number) => (at < 3250 ? 0 : at < 6000 ? 300 : 338)
    const take = alignTake(playing(onsets, late), onsets)
    expect(statuses(take)).toEqual(Array(onsets.length).fill("played"))
    expect(drifts(take)).toEqual(onsets.map((o) => late(o.atMs)))
    expect(placements(take)).toEqual(Array(onsets.length).fill(0))
  })

  test("a repeated bar reads as extra notes, then a drift change", () => {
    // Bar 2 has a dotted rhythm of its own: 0 375 500 875 1000.
    const onsets = onsetsOf(`${A} | 0.6.8{d} 0.6.16 0.6.8{d} 0.6.16 0.6.2 | ${C} | ${D}`)
    const written = onsets.map((o) => o.atMs)
    const again = written.filter((ms) => ms >= 2000 && ms < 4000)
    const rest = written.filter((ms) => ms >= 4000)
    const take = alignTake(
      [...written.filter((ms) => ms < 4000), ...[...again, ...rest].map((ms) => ms + 2000)],
      onsets,
    )
    expect(statuses(take)).toEqual(Array(onsets.length).fill("played"))
    expect(take.extra).toHaveLength(again.length)
    expect(drifts(take)).toEqual(onsets.map((o) => (o.atMs < 4000 ? 0 : 2000)))
    expect(placements(take)).toEqual(Array(onsets.length).fill(0))
  })

  test("a note far from every onset is extra, and the onset it missed stays missed", () => {
    const take = alignTake([1000, 4000], onsetsOf("0.6.1 | 0.6.1 | 0.6.1"))
    expect(statuses(take)).toEqual(["missed", "missed", "played"])
    expect(take.extra).toEqual([1000])
  })

  describe("onsets closer than the listener can split", () => {
    // The grace note sounds 62.5 ms before beat 2 (onset 1 of each bar).
    const graced = "0.6.4 3.6{gr}.16 5.6.4 0.6.4 0.6.4"

    test("share one note, timed from the nearer", () => {
      const onsets = onsetsOf(graced)
      const take = alignTake([0, 502, 1000, 1500], onsets)
      expect(statuses(take)).toEqual(Array(5).fill("played"))
      expect(offsets(take)).toEqual([0, 2, 2, 0, 0])
      // The pair is judged as one note: its gap runs to the next one.
      expect(take.onsets.map((o) => o.gapMs)).toEqual([437.5, 500, 500, 500, Infinity])
      expect(take.extra).toEqual([])
    })

    test("are timed from the one the student's own pulse points at", () => {
      // Every note 40 ms early: beat 2 is heard 22.5 ms after the grace note, and is still 40 ms early.
      const onsets = onsetsOf(`${graced} | ${QUARTERS}`)
      const take = alignTake([-40, 460, 960, 1460, 1960, 2460, 2960, 3460], onsets)
      expect(offsets(take)).toEqual(Array(9).fill(-40))
    })
  })

  describe("a legato note", () => {
    // Onset 1 is a hammer-on destination.
    const onsets = onsetsOf("3.6{h}.8 5.6.8 0.6.4 0.6.4 0.6.4")

    test("unheard is not heard, never missed", () => {
      const take = alignTake([0, 500, 1000, 1500], onsets)
      expect(statuses(take)).toEqual(["played", "not heard", "played", "played", "played"])
      expect(take.onsets[1]).toMatchObject({ playedMs: null, offsetMs: null, placementMs: null })
      expect(take.extra).toEqual([])
    })

    test("is not preferred for a note that may be the picked one before it, late", () => {
      const take = alignTake([170, 500, 1000, 1500], onsets)
      expect(statuses(take)).toEqual(["played", "not heard", "played", "played", "played"])
      expect(offsets(take)[0]).toBe(170)
    })

    test("heard is timed like any other", () => {
      expect(offsets(alignTake([0, 262, 500, 1000, 1500], onsets))).toEqual([0, 12, 0, 0, 0])
    })
  })

  describe("drift", () => {
    const fourBars = onsetsOf([A, A, A, A].join(" | "))

    test("rushed offbeats in a steady bar stay placement errors", () => {
      // Bar 2 is sixteenths, and every one that is off the beat is 40 ms early: three notes in four.
      const onsets = onsetsOf(`${A} | ${Array<string>(16).fill("0.6.16").join(" ")} | ${A}`)
      const early = (at: number) => (at >= 2000 && at < 4000 && at % 500 !== 0 ? -40 : 0)
      const take = alignTake(playing(onsets, early), onsets)
      expect(drifts(take)).toEqual(Array(onsets.length).fill(0))
      expect(placements(take)).toEqual(onsets.map((o) => early(o.atMs)))
    })

    test("one mistake on a beat stays a placement error", () => {
      const late = (at: number) => (at === 3500 ? 90 : 0)
      const take = alignTake(playing(fourBars, late), fourBars)
      expect(drifts(take)).toEqual(Array(fourBars.length).fill(0))
      expect(placements(take)).toEqual(fourBars.map((o) => late(o.atMs)))
    })

    test("one mistake after a rest stays a placement error, and moves no other note", () => {
      // The note on beat 3 of bar 2 (3000 ms) follows two beats of rest, 200 ms late.
      const onsets = onsetsOf(`0.6.4 0.6.4 0.6.4 r.4 | r.2 0.6.4 0.6.4 | ${QUARTERS}`)
      const late = (at: number) => (at === 3000 ? 200 : 0)
      const take = alignTake(playing(onsets, late), onsets)
      expect(drifts(take)).toEqual(Array(onsets.length).fill(0))
      expect(placements(take)).toEqual(onsets.map((o) => late(o.atMs)))
    })

    test("one mistake on the last beat of a long steady take stays a placement error", () => {
      // 18 beats: more than one sloped line may span, so a fit that could not span them flat either would split here.
      const onsets = onsetsOf(`${Array<string>(4).fill(QUARTERS).join(" | ")} | 0.6.4 0.6.4 r.2`)
      const early = (at: number) => (at === 8500 ? -60 : 0)
      const take = alignTake(playing(onsets, early), onsets)
      expect(drifts(take)).toEqual(Array(onsets.length).fill(0))
      expect(placements(take)).toEqual(onsets.map((o) => early(o.atMs)))
    })

    test("a dragged bar with a rest on one beat does not leak into the steady bar after it", () => {
      const onsets = onsetsOf(`0.6.4 0.6.4 0.6.4 r.4 | ${QUARTERS}`)
      const dragged = (at: number) => (at < 2000 ? 100 : 0)
      const take = alignTake(playing(onsets, dragged), onsets)
      expect(drifts(take)).toEqual(onsets.map((o) => dragged(o.atMs)))
      expect(placements(take)).toEqual(Array(onsets.length).fill(0))
    })

    test("a dragged bar of two half notes between steady ones does not leak into them", () => {
      const onsets = onsetsOf(Array<string>(4).fill("0.6.2 0.6.2").join(" | "))
      const dragged = (at: number) => (at >= 2000 && at < 4000 ? 60 : 0)
      const take = alignTake(playing(onsets, dragged), onsets)
      expect(drifts(take)).toEqual(onsets.map((o) => dragged(o.atMs)))
      expect(placements(take)).toEqual(Array(onsets.length).fill(0))
    })

    test("a gradual speed-up across a bar is drift", () => {
      // Bar 3 gains 80 ms, evenly, and bar 4 stays there.
      const gained = (at: number) => -Math.min(80, Math.max(0, (at - 4000) * 0.04))
      const take = alignTake(playing(fourBars, gained), fourBars)
      for (const onset of take.onsets) expect(Math.abs(onset.placementMs!)).toBeLessThan(12)
      expect(drifts(take).at(-1)).toBe(-80)
    })

    test("a dragged bar between steady ones does not leak into them", () => {
      const dragged = (at: number) => (at >= 2000 && at < 4000 ? 38 : 0)
      const take = alignTake(playing(fourBars, dragged), fourBars)
      expect(drifts(take)).toEqual(fourBars.map((o) => dragged(o.atMs)))
      expect(placements(take)).toEqual(Array(fourBars.length).fill(0))
    })
  })

  test("aligns what the listener hears in a take that shifts, skips and adds notes", () => {
    // Quarters, an eighth, a soft grace note before beat 4 of bar 1, then quarters.
    const onsets = onsetsOf("0.6.4 0.6.8 0.6.8 0.6.4 3.6{gr}.16 5.6.4 | 0.6.4 0.6.4 r.2")
    const written = [0, 500, 750, 1000, 1437.5, 1500, 2000, 2500]
    expect(onsets.map((o) => o.atMs)).toEqual(written)
    const shiftMs = [8, -12, 5, "skip", 4, 4, 15, -6] as const
    const extraMs = 1800
    const startFrame = SAMPLE_RATE // the take starts a second into the signal
    const frameOf = (ms: number) => startFrame + Math.round((ms / 1000) * SAMPLE_RATE)
    const signal = noise(SAMPLE_RATE * 6, 0.001, 7)
    written.forEach((ms, i) => {
      const shift = shiftMs[i]!
      if (shift === "skip") return
      const grace = i === 4
      mix(signal, pluck(SAMPLE_RATE, 110 + 20 * i, i + 1), frameOf(ms + shift), grace ? 0.2 : 1)
    })
    mix(signal, pluck(SAMPLE_RATE, 330, 99), frameOf(extraMs))
    const listener = new Listener(SAMPLE_RATE)
    const heardMs: Array<number> = []
    for (let i = 0; i < signal.length; i += 128)
      for (const note of listener.push(signal.subarray(i, i + 128), i))
        if (note.frame !== undefined) heardMs.push(((note.frame - startFrame) / SAMPLE_RATE) * 1000)

    const take = alignTake(heardMs, onsets)
    const expected = [8, -12, 5, "missed", 4, 4, 15, -6] as const
    expected.forEach((want, i) => {
      const onset = take.onsets[i]!
      if (want === "missed") expect(onset.status).toBe("missed")
      else expect(Math.abs(onset.offsetMs! - want)).toBeLessThan(1.5)
    })
    expect(take.extra).toHaveLength(1)
    expect(Math.abs(take.extra[0]! - extraMs)).toBeLessThan(1.5)
  })

  test("with nothing written every note is extra, and with nothing played every note is missed", () => {
    expect(alignTake([0, 100], [])).toEqual({ onsets: [], extra: [0, 100] })
    expect(statuses(alignTake([], onsetsOf(QUARTERS)))).toEqual(Array(4).fill("missed"))
  })
})
