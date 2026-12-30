import { expect, test } from "bun:test"
import { model } from "@coderline/alphatab"
import { scoreOf } from "../test/score.ts"
import {
  displaceAccent,
  exercise,
  invert,
  mapLimbs,
  pattern,
  repeat,
  rotate,
  sticking,
  stroke,
  toAlphaTex,
  type Exercise,
  type LimbPair,
  type Voice,
} from "./exercises.ts"

function read(source: Exercise) {
  const score = scoreOf(toAlphaTex(source))
  const track = score.tracks[0]
  return {
    score,
    track,
    bars: track.staves[0].bars.map((bar) => bar.voices[0].beats),
  }
}

const lyricOf = (beat: model.Beat): string | null => beat.lyrics?.[0] ?? null

const lyricsOf = (beats: ReadonlyArray<model.Beat>): ReadonlyArray<string | null> => beats.map(lyricOf)

const stickOf = (beats: ReadonlyArray<model.Beat>): string =>
  lyricsOf(beats)
    .filter((lyric) => lyric !== null)
    .join("")

const accentedAt = (beats: ReadonlyArray<model.Beat>): number[] =>
  beats.flatMap((beat, index) =>
    !beat.isRest && beat.notes[0]?.accentuated === model.AccentuationType.Normal ? [index] : [],
  )

const piecesOf = (track: model.Track, beats: ReadonlyArray<model.Beat>): number[] =>
  beats
    .filter((beat) => !beat.isRest)
    .map((beat) => track.percussionArticulations[beat.notes[0].percussionArticulation].outputMidiNumber)

test("the single paradiddle's eight rotations read back as figures 1 to 8", () => {
  const paradiddle = pattern("sixteenths", sticking("RLRRLRLL"))
  const figures = [
    "RLRRLRLLRLRRLRLL",
    "LRRLRLLRLRRLRLLR",
    "RRLRLLRLRRLRLLRL",
    "RLRLLRLRRLRLLRLR",
    "LRLLRLRRLRLLRLRR",
    "RLLRLRRLRLLRLRRL",
    "LLRLRRLRLLRLRRLR",
    "LRLRRLRLLRLRRLRL",
  ]
  figures.forEach((expected, index) => {
    const source = exercise({
      title: `Fig. ${index + 1}`,
      tempo: 100,
      bars: [repeat(rotate(paradiddle, index), 2)],
    })
    const { score, bars } = read(source)
    expect(score.title).toBe(`Fig. ${index + 1}`)
    expect(bars).toHaveLength(1)
    expect(bars[0].map((beat) => beat.duration)).toEqual(Array(16).fill(16))
    expect(stickOf(bars[0])).toBe(expected)
  })
})

test("the three displaced-accent scores move each bar's accents one sixteenth later", () => {
  const scores = [
    { title: "Displacing the Accent - Single Strokes", text: "RLRLRLRLRLRLRLRL" },
    { title: "Displacing the Accent - Double Strokes", text: "RRLLRRLLRRLLRRLL" },
    { title: "Displacing the Accent - Paradiddles", text: "RLRRLRLLRLRRLRLL" },
  ]
  for (const { title, text } of scores) {
    const base = pattern(
      "sixteenths",
      sticking(text).map((slot, index) => (slot !== null && index % 4 === 0 ? { ...slot, accent: true } : slot)),
    )
    const source = exercise({
      title,
      tempo: 100,
      bars: [0, 1, 2, 3].map((by) => displaceAccent(base, by)),
    })
    const { score, bars } = read(source)
    expect(score.title).toBe(title)
    expect(score.tempo).toBe(100)
    expect(bars).toHaveLength(4)
    for (let bar = 0; bar < 4; bar++) {
      expect(bars[bar]).toHaveLength(16)
      expect(bars[bar].every((beat) => beat.duration === 16 && !beat.isRest)).toBe(true)
      expect(lyricsOf(bars[bar]).join("")).toBe(text)
      expect(accentedAt(bars[bar])).toEqual([0, 4, 8, 12].map((at) => at + bar))
    }
  }
})

// General MIDI percussion keys alphaTab's default kit sounds: snare 38, acoustic bass drum 35,
// high tom 48 and pedal hi-hat 44.
const PIECES: Record<LimbPair, readonly [number, number]> = {
  "RH+LH": [38, 38],
  "RF+LF": [35, 44],
  "RH+RF": [38, 35],
  "LH+LF": [38, 44],
  "RH+LF": [38, 44],
  "LH+RF": [38, 35],
}

// With the left hand on a high tom every pair has a different ordered pair of pieces.
const DISTINCT_PIECES: Record<LimbPair, readonly [number, number]> = {
  "RH+LH": [38, 48],
  "RF+LF": [35, 44],
  "RH+RF": [38, 35],
  "LH+LF": [48, 44],
  "RH+LF": [38, 44],
  "LH+RF": [48, 35],
}

test("each of the six limb pairs plays R on its first limb and L on its second", () => {
  const text = "RLRRLRLLRLRRLRLL"
  const source = exercise({
    title: "Limb pairs",
    tempo: 100,
    bars: [pattern("sixteenths", sticking(text))],
  })
  const distinctVoices = { RH: "snare", LH: "highTom", RF: "kick", LF: "pedalHiHat" } as const
  for (const pair of Object.keys(PIECES) as LimbPair[]) {
    for (const [voices, table] of [
      [undefined, PIECES],
      [distinctVoices, DISTINCT_PIECES],
    ] as const) {
      const mapped = mapLimbs(source, pair, voices)
      const { track, bars } = read(mapped)
      const [r, l] = table[pair]
      expect(lyricsOf(bars[0]).join("")).toBe(text)
      expect(piecesOf(track, bars[0])).toEqual(text.split("").map((hand) => (hand === "R" ? r : l)))
    }
  }
  expect(source.limbs).toBe("RH+LH")
  expect(source.voices).toEqual({ RH: "snare", LH: "snare", RF: "kick", LF: "pedalHiHat" })
  const custom = exercise({
    title: "Custom voices",
    tempo: 100,
    bars: [pattern("quarters", sticking("RLRL"))],
    voices: { LH: "highTom" },
  })
  expect(mapLimbs(custom, "RH+RF", { RF: "lowTom" }).voices).toEqual({
    RH: "snare",
    LH: "highTom",
    RF: "lowTom",
    LF: "pedalHiHat",
  })
})

// General MIDI percussion keys of every kit voice in alphaTab's default percussion map.
const VOICE_PIECES: Record<Voice, number> = {
  snare: 38,
  kick: 35,
  closedHiHat: 42,
  openHiHat: 46,
  pedalHiHat: 44,
  ride: 51,
  crash: 49,
  highTom: 48,
  midTom: 47,
  lowTom: 45,
}

test("every kit voice writes the articulation alphaTab reads as that piece", () => {
  for (const voice of Object.keys(VOICE_PIECES) as Voice[]) {
    const source = exercise({
      title: voice,
      tempo: 100,
      bars: [pattern("quarters", sticking("RLRL"))],
      voices: { RH: voice, LH: voice },
    })
    const { track, bars } = read(source)
    expect(piecesOf(track, bars[0])).toEqual(Array(4).fill(VOICE_PIECES[voice]))
  }
})

test("the transforms return new patterns and keep rests, ornaments and the source intact", () => {
  const source = pattern("sixteenths", [
    stroke("R", { accent: true, grace: "flam", diddle: true }),
    null,
    stroke("L", { grace: "drag" }),
    stroke("R", { accent: true }),
  ])
  const before = structuredClone(source)
  expect(rotate(source, 1)).toEqual(
    pattern("sixteenths", [
      null,
      stroke("L", { grace: "drag" }),
      stroke("R", { accent: true }),
      stroke("R", { accent: true, grace: "flam", diddle: true }),
    ]),
  )
  expect(rotate(source, -1)).toEqual(
    pattern("sixteenths", [
      stroke("R", { accent: true }),
      stroke("R", { accent: true, grace: "flam", diddle: true }),
      null,
      stroke("L", { grace: "drag" }),
    ]),
  )
  expect(invert(source)).toEqual(
    pattern("sixteenths", [
      stroke("L", { accent: true, grace: "flam", diddle: true }),
      null,
      stroke("R", { grace: "drag" }),
      stroke("L", { accent: true }),
    ]),
  )
  expect(source).toEqual(before)

  const rhythm = pattern("sixteenths", [
    stroke("R", { accent: true }),
    null,
    stroke("L", { grace: "flam" }),
    stroke("R"),
  ])
  const beforeRhythm = structuredClone(rhythm)
  expect(displaceAccent(rhythm, 1)).toEqual(
    pattern("sixteenths", [stroke("R"), null, stroke("L", { accent: true, grace: "flam" }), stroke("R")]),
  )
  expect(displaceAccent(rhythm, 2)).toEqual(
    pattern("sixteenths", [stroke("R"), null, stroke("L", { grace: "flam" }), stroke("R", { accent: true })]),
  )
  expect(displaceAccent(rhythm, 3)).toEqual(rhythm)
  expect(displaceAccent(rhythm, -1)).toEqual(
    pattern("sixteenths", [stroke("R"), null, stroke("L", { grace: "flam" }), stroke("R", { accent: true })]),
  )
  expect(rhythm).toEqual(beforeRhythm)
})

test("flams, drags, diddles, rests and escaped titles read back as written", () => {
  const title = 'Flam "drag" \\ test'
  const source = exercise({
    title,
    tempo: 120,
    bars: [
      pattern("sixteenths", [
        stroke("R", { accent: true, grace: "flam" }),
        stroke("L", { diddle: true }),
        null,
        stroke("R", { grace: "drag" }),
        ...sticking("RLRLRLRLRLRL"),
      ]),
    ],
    voices: { RH: "snare", LH: "highTom" },
  })
  const { score, track, bars } = read(source)
  expect(score.title).toBe(title)
  expect(score.tempo).toBe(120)
  const beats = bars[0]
  expect(beats).toHaveLength(20)
  expect(beats.filter((beat) => beat.graceType !== model.GraceType.BeforeBeat).map((beat) => beat.duration)).toEqual([
    16,
    32,
    32,
    16,
    ...Array(13).fill(16),
  ])
  expect(beats.flatMap((beat, index) => (beat.graceType === model.GraceType.BeforeBeat ? [index] : []))).toEqual([
    0, 5, 6,
  ])
  expect(beats.flatMap((beat, index) => (beat.isRest ? [index] : []))).toEqual([4])
  expect(accentedAt(beats)).toEqual([1])
  const expectedLyrics = [
    "L",
    "R",
    "L",
    "L",
    null,
    "L",
    "L",
    "R",
    "R",
    "L",
    "R",
    "L",
    "R",
    "L",
    "R",
    "L",
    "R",
    "L",
    "R",
    "L",
  ]
  expect(lyricsOf(beats)).toEqual(expectedLyrics)
  expect(piecesOf(track, beats)).toEqual(
    expectedLyrics.filter((lyric) => lyric !== null).map((lyric) => (lyric === "R" ? 38 : 48)),
  )
})

test("tuplets and other meters read back with their beat values and tuplet numbers", () => {
  const eighths = read(
    exercise({
      title: "Eighth triplets",
      tempo: 90,
      bars: [pattern("eighth-triplets", sticking("RLR-RLRRLRLR"))],
    }),
  )
  const eighthBeats = eighths.bars[0]
  expect(eighthBeats).toHaveLength(12)
  expect(
    eighthBeats.every((beat) => beat.duration === 8 && beat.tupletNumerator === 3 && beat.tupletDenominator === 2),
  ).toBe(true)
  expect(eighthBeats.flatMap((beat, index) => (beat.isRest ? [index] : []))).toEqual([3])
  expect(lyricsOf(eighthBeats).join("")).toBe("RLRRLRRLRLR")

  const paradiddle = sticking("RLRRLRLL".repeat(3))
  const diddled = paradiddle.map((slot, index) =>
    index === 1 && slot !== null ? stroke(slot.hand, { diddle: true }) : slot,
  )
  const sixteenths = read(
    exercise({
      title: "Sixteenth triplets",
      tempo: 90,
      bars: [pattern("sixteenth-triplets", diddled)],
    }),
  )
  const sixteenthBeats = sixteenths.bars[0]
  expect(sixteenthBeats).toHaveLength(25)
  expect(
    sixteenthBeats.slice(0, 4).map((beat) => `${beat.duration}:${beat.tupletNumerator}/${beat.tupletDenominator}`),
  ).toEqual(["16:3/2", "32:6/4", "32:6/4", "16:3/2"])
  expect(
    sixteenthBeats
      .slice(3)
      .every((beat) => beat.duration === 16 && beat.tupletNumerator === 3 && beat.tupletDenominator === 2),
  ).toBe(true)
  expect(lyricsOf(sixteenthBeats).join("")).toBe("RLLRRLRLLRLRRLRLLRLRRLRLL")

  const seven = read(
    exercise({
      title: "Seven eight",
      tempo: 80,
      meter: { numerator: 7, denominator: 8 },
      bars: [pattern("sixteenths", sticking("RLRLRLRLRLRLRL"))],
    }),
  )
  expect(seven.score.masterBars[0].timeSignatureNumerator).toBe(7)
  expect(seven.score.masterBars[0].timeSignatureDenominator).toBe(8)
  expect(seven.bars[0]).toHaveLength(14)
  expect(seven.bars[0].every((beat) => beat.duration === 16)).toBe(true)
  expect(lyricsOf(seven.bars[0]).join("")).toBe("RLRLRLRLRLRLRL")
})

test("input that cannot fill a bar throws instead of writing an unreadable score", () => {
  const short = pattern("sixteenths", sticking("RLRRLRLL"))
  expect(() => toAlphaTex(exercise({ title: "Short", tempo: 100, bars: [repeat(short, 2), short] }))).toThrow(
    "Bar 2 has 8 slots",
  )
  expect(() => toAlphaTex(exercise({ title: "Empty", tempo: 100, bars: [] }))).toThrow("at least one bar")
  expect(() =>
    toAlphaTex(
      exercise({
        title: "Odd",
        tempo: 100,
        meter: { numerator: 7, denominator: 8 },
        bars: [pattern("quarters", sticking("RLR"))],
      }),
    ),
  ).toThrow("cannot be filled evenly")
  expect(() => sticking("RLX")).toThrow("position 3")
  expect(() => repeat(short, 0)).toThrow("at least once")
})
