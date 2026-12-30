import { expect, test } from "bun:test"
import { Effect, Schema } from "effect"
import { model } from "@coderline/alphatab"
import { scoreOf } from "../test/score.ts"
import {
  AlphaTexError,
  Meter,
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
  type Pattern,
  type Stroke,
  type Voice,
} from "./exercises.ts"

/** Runs one of the module's effects: it is synchronous, so the test just unwraps it. */
const run = <A, E>(effect: Effect.Effect<A, E>): A => Effect.runSync(effect)

/** Flips one of the module's effects to its failure, which is a value. */
const failure = <A, E>(effect: Effect.Effect<A, E>): E => Effect.runSync(Effect.flip(effect))

/** The strokes a sticking string spells. */
const spelled = (text: string): ReadonlyArray<Stroke | null> => run(sticking(text))

function read(source: Exercise) {
  const score = scoreOf(run(toAlphaTex(source)))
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
  const paradiddle = pattern("sixteenths", spelled("RLRRLRLL"))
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
      bars: [run(repeat(run(rotate(paradiddle, index)), 2))],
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
      spelled(text).map((slot, index) => (slot !== null && index % 4 === 0 ? { ...slot, accent: true } : slot)),
    )
    const source = exercise({
      title,
      tempo: 100,
      bars: [0, 1, 2, 3].map((by) => run(displaceAccent(base, by))),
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
    bars: [pattern("sixteenths", spelled(text))],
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
    bars: [pattern("quarters", spelled("RLRL"))],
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
      bars: [pattern("quarters", spelled("RLRL"))],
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
  expect(run(rotate(source, 1))).toEqual(
    pattern("sixteenths", [
      null,
      stroke("L", { grace: "drag" }),
      stroke("R", { accent: true }),
      stroke("R", { accent: true, grace: "flam", diddle: true }),
    ]),
  )
  expect(run(rotate(source, -1))).toEqual(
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
  expect(run(displaceAccent(rhythm, 1))).toEqual(
    pattern("sixteenths", [stroke("R"), null, stroke("L", { accent: true, grace: "flam" }), stroke("R")]),
  )
  expect(run(displaceAccent(rhythm, 2))).toEqual(
    pattern("sixteenths", [stroke("R"), null, stroke("L", { grace: "flam" }), stroke("R", { accent: true })]),
  )
  expect(run(displaceAccent(rhythm, 3))).toEqual(rhythm)
  expect(run(displaceAccent(rhythm, -1))).toEqual(
    pattern("sixteenths", [stroke("R"), null, stroke("L", { grace: "flam" }), stroke("R", { accent: true })]),
  )
  expect(rhythm).toEqual(beforeRhythm)
})

// Inverting hands swaps a stroke that names a limb to the opposite limb (hands
// with hands, feet with feet) and keeps a stroke that names a kit piece on it.
test("inverting hands swaps limb pieces with their opposites and keeps kit pieces", () => {
  const named = pattern("sixteenths", [
    stroke("R", { piece: "RH", accent: true }),
    stroke("R", { piece: "crash" }),
    null,
    stroke("L", { piece: "LF", diddle: true }),
  ])
  expect(invert(named)).toEqual(
    pattern("sixteenths", [
      stroke("L", { piece: "LH", accent: true }),
      stroke("L", { piece: "crash" }),
      null,
      stroke("R", { piece: "RF", diddle: true }),
    ]),
  )
  expect(named).toEqual(
    pattern("sixteenths", [
      stroke("R", { piece: "RH", accent: true }),
      stroke("R", { piece: "crash" }),
      null,
      stroke("L", { piece: "LF", diddle: true }),
    ]),
  )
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
        ...spelled("RLRLRLRLRLRL"),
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
  // A grace beat is on the piece its main stroke plays (a flam is two strokes
  // on one drum), not on the piece the grace hand is mapped to.
  expect(piecesOf(track, beats)).toEqual([38, 38, 48, 48, 38, 38, 38, 38, 48, 38, 48, 38, 48, 38, 48, 38, 48, 38, 48])
})

test("tuplets and other meters read back with their beat values and tuplet numbers", () => {
  const eighths = read(
    exercise({
      title: "Eighth triplets",
      tempo: 90,
      bars: [pattern("eighth-triplets", spelled("RLR-RLRRLRLR"))],
    }),
  )
  const eighthBeats = eighths.bars[0]
  expect(eighthBeats).toHaveLength(12)
  expect(
    eighthBeats.every((beat) => beat.duration === 8 && beat.tupletNumerator === 3 && beat.tupletDenominator === 2),
  ).toBe(true)
  expect(eighthBeats.flatMap((beat, index) => (beat.isRest ? [index] : []))).toEqual([3])
  expect(lyricsOf(eighthBeats).join("")).toBe("RLRRLRRLRLR")

  const paradiddle = spelled("RLRRLRLL".repeat(3))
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
  // A diddle inside a tuplet halves the note value and keeps the tuplet: three
  // in the time of two, whatever the note value, so the bar's groups stay
  // complete threes instead of mixed sextuplets.
  expect(
    sixteenthBeats.slice(0, 4).map((beat) => `${beat.duration}:${beat.tupletNumerator}/${beat.tupletDenominator}`),
  ).toEqual(["16:3/2", "32:3/2", "32:3/2", "16:3/2"])
  expect(sixteenthBeats.every((beat) => beat.tupletGroup?.isFull === true)).toBe(true)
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
      bars: [pattern("sixteenths", spelled("RLRLRLRLRLRLRL"))],
    }),
  )
  expect(seven.score.masterBars[0].timeSignatureNumerator).toBe(7)
  expect(seven.score.masterBars[0].timeSignatureDenominator).toBe(8)
  expect(seven.bars[0]).toHaveLength(14)
  expect(seven.bars[0].every((beat) => beat.duration === 16)).toBe(true)
  expect(lyricsOf(seven.bars[0]).join("")).toBe("RLRLRLRLRLRLRL")
})

test("a stroke can name a limb or a kit piece, and reads back through alphaTab", () => {
  // The three-limb linear fill RH LH RF spells R L in sticking, with the third
  // stroke named onto the right foot; accents can sit on a crash no limb plays.
  const linear = exercise({
    title: "Linear fill",
    tempo: 100,
    bars: [
      pattern("sixteenths", [
        stroke("R"),
        stroke("L"),
        stroke("R", { piece: "RF" }),
        stroke("R", { piece: "crash", accent: true }),
        ...spelled("RLRLRLRLRLRL"),
      ]),
    ],
  })
  const { track, bars } = read(linear)
  expect(lyricsOf(bars[0]).join("")).toBe("RLRRRLRLRLRLRLRL")
  expect(accentedAt(bars[0])).toEqual([3])
  expect(piecesOf(track, bars[0])).toEqual([38, 38, 35, 49, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38])

  // One stroke moved to a tom: the sticking stays legible while the piece moves.
  const tomed = exercise({
    title: "Moved to a tom",
    tempo: 100,
    bars: [
      pattern(
        "quarters",
        spelled("RLRL").map((slot, at): Stroke | null =>
          at === 1 && slot !== null ? { ...slot, piece: "highTom" } : slot,
        ),
      ),
    ],
  })
  const tom = read(tomed)
  expect(piecesOf(tom.track, tom.bars[0])).toEqual([38, 48, 38, 38])

  // A flam on a named piece puts its grace beat on the same piece, opposite hand.
  const flammed = exercise({
    title: "Crash flam",
    tempo: 100,
    bars: [pattern("quarters", [stroke("R", { piece: "crash", grace: "flam", accent: true }), ...spelled("LRL")])],
  })
  const flam = read(flammed)
  expect(lyricsOf(flam.bars[0]).join("")).toBe("LRLRL")
  expect(accentedAt(flam.bars[0])).toEqual([1])
  expect(piecesOf(flam.track, flam.bars[0])).toEqual([49, 49, 38, 38, 38])

  // Remapping plays hand strokes and limb strokes with the new voices and keeps
  // a stroke that names a piece on that piece.
  const remapped = mapLimbs(
    exercise({
      title: "Remapped",
      tempo: 100,
      bars: [
        pattern("quarters", [stroke("R"), stroke("R", { piece: "RF" }), stroke("R", { piece: "kick" }), stroke("L")]),
      ],
    }),
    "RF+LF",
    { RF: "lowTom" },
  )
  const remap = read(remapped)
  expect(piecesOf(remap.track, remap.bars[0])).toEqual([45, 45, 35, 44])
})

test("input that cannot fill a bar fails with a tagged error instead of writing an unreadable score", () => {
  const short: Pattern = pattern("sixteenths", spelled("RLRRLRLL"))
  const barError = failure(toAlphaTex(exercise({ title: "Short", tempo: 100, bars: [run(repeat(short, 2)), short] })))
  expect(barError._tag).toBe("AlphaTexError")
  expect(barError.message).toBe("Bar 2 has 8 slots, and 4/4 in sixteenths needs 16.")
  expect(failure(toAlphaTex(exercise({ title: "Empty", tempo: 100, bars: [] })))).toEqual(
    new AlphaTexError({ message: "An exercise needs at least one bar." }),
  )
  const odd = failure(
    toAlphaTex(
      exercise({
        title: "Odd",
        tempo: 100,
        meter: { numerator: 7, denominator: 8 },
        bars: [pattern("quarters", spelled("RLR"))],
      }),
    ),
  )
  expect(odd._tag).toBe("AlphaTexError")
  expect(odd.message).toBe("7/8 cannot be filled evenly with quarters.")
  const stickingError = failure(sticking("RLX"))
  expect(stickingError._tag).toBe("StickingError")
  expect(stickingError.message).toContain("position 3")
  const repeatError = failure(repeat(short, 0))
  expect(repeatError._tag).toBe("RepeatError")
  expect(repeatError.message).toContain("at least once")
  expect(failure(rotate(short, 0.5))._tag).toBe("RotateError")
  expect(failure(displaceAccent(short, 0.5))._tag).toBe("DisplaceError")
  // The offset is checked even when there is nothing to move: an empty pattern
  // and an all-rest pattern both fail typed, not succeed.
  expect(failure(rotate(pattern("sixteenths", []), 0.5))._tag).toBe("RotateError")
  expect(failure(displaceAccent(pattern("sixteenths", spelled("----")), 0.5))._tag).toBe("DisplaceError")
})

test("the meter takes only what alphaTab's reader takes", () => {
  // The kit reads alphaTex through readPhrase, and that reader takes numerators
  // 1 to 32 and power-of-two denominators: 33/4 is refused there even though
  // some other load paths continue. The schema owns the rule, so the writer
  // fails before alphaTab sees the text.
  const over = exercise({ title: "Over", tempo: 100, bars: [pattern("quarters", spelled("RLRL"))] })
  const tooWide: Exercise = { ...over, meter: { numerator: 33, denominator: 4 } }
  expect(failure(toAlphaTex(tooWide))._tag).toBe("AlphaTexError")
  expect(failure(toAlphaTex(tooWide)).message).toContain("numerator")
  const full = (strokes: ReadonlyArray<Stroke | null>) =>
    exercise({
      title: "Wide",
      tempo: 100,
      meter: { numerator: 32, denominator: 4 },
      bars: [pattern("quarters", strokes)],
    })
  const thirtyTwo = read(full(spelled("RLRL".repeat(8))))
  expect(thirtyTwo.score.masterBars[0].timeSignatureNumerator).toBe(32)
  // Denominators: alphaTab's reader takes only powers of two, so the schema refuses the rest.
  expect(() => Schema.decodeUnknownSync(Meter)({ numerator: 4, denominator: 3 })).toThrow()
  expect(() => Schema.decodeUnknownSync(Meter)({ numerator: 4, denominator: 6 })).toThrow()
  expect(() => Schema.decodeSync(Meter)({ numerator: 0, denominator: 4 })).toThrow()
  for (const denominator of [1, 2, 4, 8, 16, 32, 64, 128] as const) {
    expect(Schema.decodeSync(Meter)({ numerator: 4, denominator })).toEqual({ numerator: 4, denominator })
  }
})
