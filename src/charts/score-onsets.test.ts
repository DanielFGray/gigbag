import { describe, expect, test } from "bun:test"
import { playOrder } from "../click/clicks.ts"
import { readPhrase } from "./phrase.ts"
import { type ScoreOnsetOptions, scoreClicks, scoreOnsets, scoreRunBars } from "./score-onsets.ts"

function scoreOf(tex: string) {
  const read = readPhrase(tex, null)
  if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
  return read.score
}

const options = (o: Partial<ScoreOnsetOptions> = {}): ScoreOnsetOptions => ({
  track: 0,
  bars: { first: 0, last: 0 },
  speed: 1,
  ...o,
})

/** Each onset as `atMs:key,key`, durations left out. */
const timeline = (tex: string, o: Partial<ScoreOnsetOptions> = {}) =>
  scoreOnsets(scoreOf(tex), options(o)).map((onset) => `${round(onset.atMs)}:${onset.pitches.join(",")}`)

const round = (ms: number) => Math.round(ms * 10) / 10

describe("scoreOnsets", () => {
  // At 120 BPM a quarter note is 500 ms. String 6 open is E2, MIDI 40.
  test("a chord is one onset; a tied note and a rest start nothing", () => {
    const tex = "\\tempo 120 . 0.6.4 (0.6{t}).4 (0.5 2.4 2.3).4 r.4 | 3.6.2 3.6.2"
    expect(timeline(tex, { bars: { first: 0, last: 1 } })).toEqual(["0:40", "1000:45,52,57", "2000:43", "3000:43"])
    expect(scoreOnsets(scoreOf(tex), options()).map((onset) => onset.durationMs)).toEqual([1000, 500])
  })

  test("a strum starts at its first string, and a tempo change retimes what follows", () => {
    // 100 BPM: a quarter is 600 ms; the second bar is at 50 BPM, its whole note 4800 ms.
    const tex = "\\tempo 100 . (0.6 2.5 2.4).4{bd} 0.6.4 0.6.2 | \\tempo 50 0.6.1"
    expect(timeline(tex, { bars: { first: 0, last: 1 } })).toEqual(["0:40,47,52", "600:40", "1200:40", "2400:40"])
    expect(scoreOnsets(scoreOf(tex), options({ bars: { first: 1, last: 1 } }))[0]?.durationMs).toBe(4800)
  })

  test("times are counted from the run's first beat, at the practice speed", () => {
    const tex = "\\tempo 120 . 0.6.2 0.5.2 | 1.6.2 2.6.2"
    expect(timeline(tex, { bars: { first: 1, last: 1 } })).toEqual(["0:41", "1000:42"])
    expect(timeline(tex, { bars: { first: 1, last: 1 }, speed: 0.5 })).toEqual(["0:41", "2000:42"])
  })

  describe("in play order", () => {
    // Bars 0-1 repeat; bar 2 opens with a grace note, played before its beat.
    const tex = "\\tempo 120 . \\ro 0.6.2 0.5.2 | \\rc 2 1.6.1 | 3.6{gr}.16 5.6.2 r.2"

    test("a repeat inside the run plays as written", () => {
      expect(timeline(tex, { bars: { first: 0, last: 2 } })).toEqual([
        "0:40",
        "1000:45",
        "2000:41",
        "4000:40",
        "5000:45",
        "6000:41",
        "7937.5:43",
        "8000:45",
      ])
    })

    test("a run inside a repeat plays once", () => {
      expect(timeline(tex, { bars: { first: 0, last: 1 } })).toEqual(["0:40", "1000:45", "2000:41"])
    })

    test("a grace note before the run's first beat belongs to the run, and to no run before it", () => {
      expect(timeline(tex, { bars: { first: 2, last: 2 } })).toEqual(["-62.5:43", "0:45"])
      expect(timeline(tex, { bars: { first: 1, last: 1 } })).toEqual(["0:41"])
    })
  })

  test("a run of no particular bars is the whole score, a repeat at its end included", () => {
    const score = scoreOf("\\tempo 120 . 0.6.1 | \\ro 0.5.1 | \\rc 2 0.4.1")
    const run = { track: 0, speed: 1 }
    expect(scoreOnsets(score, run).map((onset) => onset.pitches[0])).toEqual([40, 45, 50, 45, 50])
    expect(scoreRunBars(score, run).map(({ bar, startMs, endMs }) => [bar, startMs, endMs])).toEqual([
      [0, 0, 2000],
      [1, 2000, 4000],
      [2, 4000, 6000],
      [1, 6000, 8000],
      [2, 8000, 10000],
    ])
  })

  test("a bar's clicks follow its meter, and a pick-up's are counted back from its end", () => {
    const score = scoreOf("\\tempo 120 . \\ac 0.6.4 | \\ts 3 4 0.6.2{d}")
    expect(scoreRunBars(score, { track: 0, speed: 1 }).map((bar) => bar.beatsMs)).toEqual([[0], [500, 1000, 1500]])
  })

  test("only the chosen track's notes count, from all its staves and voices", () => {
    const tex = '\\tempo 120 . \\track "Lead" 0.6.1 | \\track "Bass" \\staff {score} C2.2 D2.2'
    expect(timeline(tex, { track: 0 })).toEqual(["0:40"])
    expect(timeline(tex, { track: 1 })).toEqual(["0:36", "1000:38"])
  })

  test("each onset names the beats it comes from", () => {
    const [chord] = scoreOnsets(scoreOf("\\tempo 120 . (0.5 2.4).1"), options())
    expect(chord?.beats.map((beat) => beat.notes.length)).toEqual([2])
  })

  test("an onset's beats are only the written beats that start its notes, not those still sounding", () => {
    const beatsOf = (tex: string) =>
      scoreOnsets(scoreOf(`\\tempo 120 . ${tex}`), options()).map((onset) =>
        onset.beats.map((beat) => `${beat.voice.index}:${beat.index}`),
      )
    // Voice 2's whole note still sounds at 500 ms, but only voice 1's second quarter starts there.
    expect(beatsOf("\\voice 0.6.4 2.6.4 \\voice 0.1.1")).toEqual([["0:0", "1:0"], ["0:1"]])
    // A rest in another voice starts nothing either.
    expect(beatsOf("\\voice 0.6.4 2.6.4 3.6.4 5.6.4 \\voice r.2 0.5.2")).toEqual([
      ["0:0"],
      ["0:1"],
      ["0:2", "1:1"],
      ["0:3"],
    ])
    // A trill or tremolo later stroke comes from the held beat that re-strikes it.
    expect(beatsOf("\\voice 0.6{tp 3}.1 \\voice r.2 r.2")).toEqual([["0:0"], ["0:0"]])
    expect(beatsOf("\\voice 0.6{tr 2}.1 \\voice r.2 r.2")).toEqual([["0:0"], ["0:0"]])
  })

  test("trill and tremolo strokes through ties keep their pitches and source beat", () => {
    const trill = "\\tempo 120 . 0.6{tr 2 32}.2 0.6{t}.2"
    expect(timeline(trill)).toEqual(["0:40,42", "1000:40,42"])
    const tremolo = "\\tempo 120 . 0.6.1{tp 3} | 0.6{t}.1"
    const run = options({ bars: { first: 1, last: 1 } })
    const onsets = scoreOnsets(scoreOf(tremolo), run)
    expect(
      onsets.map(({ atMs, pitches, beats, position }) => ({
        atMs,
        pitches,
        sourceBars: beats.map((beat) => beat.voice.bar.index),
        bar: position.bar.index,
      })),
    ).toEqual([{ atMs: 0, pitches: [40], sourceBars: [0], bar: 1 }])
  })

  test("delayed strum strings in another voice's slices keep their source beat", () => {
    const tex = "\\tempo 120 . \\voice (0.6 2.5 2.4 1.3 0.2 0.1).1{bd} \\voice 0.1.64 r.64 r.32 r.16 r.8 r.4 r.2"
    const onsets = scoreOnsets(scoreOf(tex), options())
    expect(onsets.map(({ pitches, beats }) => [pitches, beats.map((beat) => beat.voice.index)])).toEqual([
      [
        [40, 47, 64],
        [0, 1],
      ],
      [[52, 56], [0]],
      [[59, 64], [0]],
    ])
  })

  describe("legato marks an onset that may start without an attack", () => {
    /** One mark per onset: `L` legato, `.` plainly attacked. */
    const marks = (tex: string, track = 0) => {
      const score = scoreOf(`\\tempo 120 . ${tex}`)
      const bars = { first: 0, last: score.masterBars.length - 1 }
      return scoreOnsets(score, options({ bars, track }))
        .map((onset) => (onset.legato ? "L" : "."))
        .join("")
    }

    test.each([
      ["hammer-ons and pull-offs", "3.3{h}.4 5.3{h}.4 3.3.4 3.3.4", ".LL."],
      ["a shift slide's destination", "3.3{ss}.4 5.3.4 5.3.2", ".L."],
      ["not a slide in from nowhere", "3.3.4 5.3{sib}.4 5.3{sia}.2", "..."],
      ["left-hand and beat taps", "3.3{lht}.4 5.3{tt}.4 3.3.2", "LL."],
      ["a legato beat", "3.3{legatoorigin}.4 5.3.4 3.3.2", ".L."],
      ["every note a slur passes over", "0.6{slur a}.4 2.6.4 | 3.6.4 5.6{slur a}.4 7.6.2", ".LLL."],
      ["the whole chord a slur ends on", "0.6{slur a}.4 2.6.4 (3.6{slur a} 5.5).2", ".LL"],
      ["a hammered grace note's beat", "0.6.1 | 3.3{gr h}.16 5.3.1", "..L"],
      ["an on-beat grace note's beat", "3.3{gr ob h}.16 5.3.1", ".L"],
    ])("%s", (_, tex, expected) => {
      expect(marks(tex)).toBe(expected)
    })

    test("one plain attack in a chord makes the onset plain", () => {
      expect(marks("(3.3{h} 1.2).4 (5.3 1.2).4 (3.3{h} 1.2{h}).4 (5.3 3.2).4")).toBe("...L")
    })

    test("another track's notes at the same moment do not count", () => {
      const tex = '\\track "Lead" 3.3{h}.4 5.3.4 \\track "Rhythm" 0.6.4 2.6.4'
      expect(marks(tex, 0)).toBe(".L")
      expect(marks(tex, 1)).toBe("..")
    })

    test("notes that only ring on do not count: ties and other voices", () => {
      expect(marks("(3.3{h} 1.2).2 (5.3 1.2{t}).2")).toBe(".L")
      expect(marks("\\voice 3.3{h}.4 5.3.4 \\voice 0.6.2")).toBe(".L")
    })

    test("a tremolo's later strokes are attacks", () => {
      // The other voice's rests split the held note, so its second half starts no written note.
      expect(marks("\\voice 0.6{tp 3}.1 \\voice r.2 r.2")).toBe("..")
    })
  })

  test("a note that rings past the run's end sounds only as long as the run does", () => {
    const slide = "\\tempo 120 . r.2 3.3{sl}.2 | 5.3.1" // the legato slide runs on into bar 2
    expect(
      scoreOnsets(scoreOf(slide), options({ bars: { first: 0, last: 1 } })).map((onset) => onset.durationMs),
    ).toEqual([3000])
    expect(scoreOnsets(scoreOf(slide), options()).map((onset) => onset.durationMs)).toEqual([1000])
    const tie = "\\tempo 120 . r.2 0.6.2 | 0.6{t}.1"
    expect(
      scoreOnsets(scoreOf(tie), options({ bars: { first: 0, last: 1 } })).map((onset) => onset.durationMs),
    ).toEqual([3000])
    expect(scoreOnsets(scoreOf(tie), options()).map((onset) => onset.durationMs)).toEqual([1000])
  })

  test("a run the score never plays has no onsets", () => {
    expect(timeline("0.6.1", { bars: { first: 3, last: 4 } })).toEqual([])
  })
})

describe("scoreClicks", () => {
  /** The run's clicks as `ms` after the run's start, `!` marking an accent; and the count-in. */
  const clicksOf = (tex: string, o: Partial<ScoreOnsetOptions> = {}) => {
    const clicks = scoreClicks(scoreOf(tex), options(o))
    if (clicks === undefined) throw new Error("the run never plays")
    const at = [...clicks.clicks].map(
      (click) => `${round((click.seconds - clicks.startSeconds) * 1000)}${click.accent ? "!" : ""}`,
    )
    return { at, countIn: clicks.countIn, startMs: round(clicks.startSeconds * 1000) }
  }

  // 4/4 quarters at 120, a 6/8 bar of eighths, then 4/4 quarters at 60.
  const tex =
    "\\tempo 120 . 0.6.4 0.6.4 0.6.4 0.6.4 | \\ts 6 8 0.6.8 0.6.8 0.6.8 0.6.8 0.6.8 0.6.8 | \\ts 4 4 \\tempo 60 0.6.4 0.6.4 0.6.4 0.6.4"
  const run = { bars: { first: 0, last: 2 }, speed: 0.5 }

  test("each bar clicks its meter through a tempo change, at the practice speed", () => {
    // At half speed a quarter at 120 is 1000 ms, a dotted quarter 1500 ms, a quarter at 60 2000 ms.
    expect(clicksOf(tex, run)).toEqual({
      at: ["0!", "1000", "2000", "3000", "4000!", "5500", "7000!", "9000", "11000", "13000"],
      countIn: { beats: 8, beatsPerBar: 4, accents: [0], secondsPerBeat: 1 },
      startMs: 8000,
    })
  })

  test("every click falls on a written on-beat note, as scoreOnsets times it", () => {
    const onsets = new Set(scoreOnsets(scoreOf(tex), options(run)).map((onset) => round(onset.atMs)))
    for (const click of clicksOf(tex, run).at) expect(onsets).toContain(Number.parseFloat(click))
  })

  test("the count-in follows the first bar's meter", () => {
    // Two bars of 6/8 counted in dotted quarters: 4 clicks, 1500 ms apart at half speed.
    expect(clicksOf(tex, { bars: { first: 1, last: 1 }, speed: 0.5 })).toEqual({
      at: ["0!", "1500"],
      countIn: { beats: 4, beatsPerBar: 2, accents: [0], secondsPerBeat: 1.5 },
      startMs: 6000,
    })
  })

  test("a pick-up is counted in so the next bar starts after whole count-in bars", () => {
    // A quarter pick-up sounds on the count-in's 8th click, unaccented.
    expect(clicksOf("\\tempo 120 \\ac . 0.6.4 | 0.6.4 0.6.4 0.6.4 0.6.4", { bars: { first: 0, last: 1 } })).toEqual({
      at: ["0", "500!", "1000", "1500", "2000"],
      countIn: { beats: 7, beatsPerBar: 4, accents: [0], secondsPerBeat: 0.5 },
      startMs: 3500,
    })
    // An eighth pick-up starts on the "and" after the count-in's last click; no click sounds in it.
    expect(clicksOf("\\tempo 120 \\ac . 0.6.8 | 0.6.4 0.6.4 0.6.4 0.6.4", { bars: { first: 0, last: 1 } })).toEqual({
      at: ["250!", "750", "1250", "1750"],
      countIn: { beats: 8, beatsPerBar: 4, accents: [0], secondsPerBeat: 0.5 },
      startMs: 3750,
    })
    // In 2/4 a 1-beat pick-up would leave only 3 count-in clicks, so another full bar is added (5 clicks).
    expect(clicksOf("\\tempo 120 \\ts 2 4 \\ac . 0.6.4 | 0.6.4 0.6.4", { bars: { first: 0, last: 1 } })).toEqual({
      at: ["0", "500!", "1000"],
      countIn: { beats: 5, beatsPerBar: 2, accents: [0], secondsPerBeat: 0.5 },
      startMs: 2500,
    })
  })

  /** Which of each bar's clicks are accented, `x` for an accent. `bars` gives the clicks per bar. */
  const accentsOf = (tex: string, bars: ReadonlyArray<number>) => {
    const clicks = scoreClicks(scoreOf(tex), options({ bars: { first: 0, last: bars.length - 1 } }))!
    // As the engine plays them: the count-in's clicks, then the run's.
    const played = [...playOrder(clicks)].map((click) => (click.accent ? "x" : ".")).join("")
    let at = clicks.countIn.beats
    return { bars: bars.map((n) => played.slice(at, (at += n))), countIn: played.slice(0, clicks.countIn.beats) }
  }

  test("an odd meter with no grouping in the score is accented in 2s ending in a 3, count-in too", () => {
    expect(accentsOf("\\ts 7 8 r.16 | \\ts 15 16 r.16 | \\ts 5 4 r.16", [7, 15, 5])).toEqual({
      bars: ["x.x.x..", "x.x.x.x.x.x.x..", "x.x.."],
      countIn: "x.x.x..x.x.x..",
    })
  })

  test("a grouping written in the score wins, and carries on to later bars it fits", () => {
    const tex =
      "\\ts 7 8 \\beaming (16 2 2 2 2 2 2 2) \\beaming (8 2 3 2) r.16 | r.16 | \\ts 4 4 r.16 | \\ts 4 4 \\beaming (8 3 3 2) r.16"
    // The coarser rule groups the 7/8 bar, though the finer one is written first. Carried into 4/4, which it
    // does not fill, 2+3+2 would accent beat 2. 3+3+2 eighths puts a group start between quarter clicks.
    expect(accentsOf(tex, [7, 7, 4, 4]).bars).toEqual(["x.x..x.", "x.x..x.", "x...", "x..x"])
  })

  test("groups no longer than a click add no accents", () => {
    const tex = "\\ts 4 4 \\beaming (8 2 2 2 2) r.16 | \\ts 6 8 r.16 | \\ts 9 8 r.16"
    expect(accentsOf(tex, [4, 2, 3]).bars).toEqual(["x...", "x.", "x.."])
  })
})
