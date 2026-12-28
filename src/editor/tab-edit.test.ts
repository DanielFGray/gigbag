import { describe, expect, test } from "bun:test"
import { model } from "@coderline/alphatab"
import {
  applyCommand,
  barsOffLength,
  canEditAsTab,
  EMPTY_TAB,
  initialState,
  JOIN_DIGITS_MS,
  normalize,
  positionOf,
  read,
  tabStaff,
  type TabCommand,
  type TabState,
  type Technique,
} from "./tab-edit.ts"

/** Applies the commands in order. */
const play = (state: TabState, ...commands: Array<TabCommand>): TabState => commands.reduce(applyCommand, state)

/** Types a fret as its digits, far enough apart in time from anything before. */
let clock = 0
const fret = (value: number): Array<TabCommand> => {
  clock += 10_000
  return String(value)
    .split("")
    .map((digit, i) => ({ type: "digit", digit: Number(digit), atMs: clock + i * 100 }))
}

const right: TabCommand = { type: "move", by: 1 }
const left: TabCommand = { type: "move", by: -1 }
const down: TabCommand = { type: "string", by: 1 }

/** Each bar of the edited track's tab staff, as "duration:fret/tabString+…" per beat, "r" for a rest. */
function bars(state: TabState, track = 0): Array<string> {
  const staff = tabStaff(read(state.tex), track)!
  const strings = staff.tuning.length
  return staff.bars.map((bar) =>
    bar.voices[0]!.beats.map((beat) => {
      if (beat.isEmpty) return "_"
      const length = `${beat.duration}${beat.dots ? "." : ""}${beat.tupletNumerator === 3 ? "t" : ""}`
      const notes = beat.notes
        .map((note) => `${note.isTieDestination ? "-" : note.fret}/${strings - note.string + 1}`)
        .sort()
      return `${length}:${notes.join("+") || "r"}`
    }).join(" "),
  )
}

const RIFF = String.raw`\title "Riff" \tempo 100
\track "Guitar" \staff {tabs score} \tuning e5 b4 g4 d4 a3 e3
\ts 4 4
:8 0.6 3.6 5.6{h} 5.6 3.5{b (0 4)} 5.5 (0.3 2.4).4 |
:8 {tu 3} 7.3 5.3 7.3 {tu 3} 5.4 7.4 5.4 :4 5.3{v} 3.6{pm} |
:2 (0.6 2.5 2.4 1.3 0.2 0.1) :4 3.6{sl} 5.6
\track "Bass" \staff {tabs} \tuning g2 d2 a1 e1
:2 0.4 3.4 | 5.3 7.3 | 0.4`

describe("the text", () => {
  test("a normalized text reads back to itself", () => {
    const once = normalize(RIFF)
    expect(normalize(once)).toBe(once)
  })

  test("finishing a read score again changes nothing it writes", () => {
    const state = initialState(RIFF)
    // A move changes no text; a dot and its removal run the read, change, finish and write path twice.
    expect(play(state, { type: "dot" }, { type: "dot" }).tex).toBe(state.tex)
  })

  test("a command that changes nothing returns the same text", () => {
    const state = initialState(RIFF)
    expect(play(state, right, right, down, left).tex).toBe(state.tex)
  })
})

describe("what the editor takes", () => {
  test("a blank text starts as an empty guitar part", () => {
    expect(bars(initialState("  "))).toEqual(["4:r"])
    expect(canEditAsTab("")).toBe(true)
  })

  test("a part with no strings, or text alphaTab cannot read, is left alone", () => {
    expect(canEditAsTab(String.raw`\track "Drums" \instrument percussion \articulation defaults 42.4`)).toBe(false)
    expect(canEditAsTab(String.raw`\track "Piano" \staff {score} \instrument acousticgrandpiano c4 d4`)).toBe(false)
    expect(canEditAsTab(String.raw`\track "Guitar" \staff {tabs} (((`)).toBe(false)
    expect(canEditAsTab(RIFF)).toBe(true)
    expect(canEditAsTab(RIFF, 5)).toBe(false)
  })
})

describe("frets", () => {
  test("a digit writes the fret on the cursor's string, counted from the highest", () => {
    const state = play(initialState(EMPTY_TAB), ...fret(3))
    expect(bars(state)).toEqual(["4:3/1"])
    expect(bars(play(state, down, down, down, down, down, ...fret(5)))).toEqual(["4:3/1+5/6"])
  })

  test(`two digits within ${JOIN_DIGITS_MS} ms are one fret`, () => {
    const joined = play(initialState(EMPTY_TAB), ...fret(12))
    expect(bars(joined)).toEqual(["4:12/1"])
    const apart = play(
      initialState(EMPTY_TAB),
      { type: "digit", digit: 1, atMs: 0 },
      { type: "digit", digit: 2, atMs: JOIN_DIGITS_MS + 1 },
    )
    expect(bars(apart)).toEqual(["4:2/1"])
  })

  test("a second digit that would pass the highest fret starts a new fret", () => {
    const state = play(
      initialState(EMPTY_TAB),
      { type: "digit", digit: 3, atMs: 0 },
      { type: "digit", digit: 5, atMs: 50 },
    )
    expect(bars(state)).toEqual(["4:5/1"])
  })

  test("a move between digits keeps them apart", () => {
    const state = play(initialState(EMPTY_TAB), { type: "digit", digit: 1, atMs: 0 }, down, {
      type: "digit",
      digit: 2,
      atMs: 50,
    })
    expect(bars(state)).toEqual(["4:1/1+2/2"])
  })

  test("typing over a tied note makes it a fretted note", () => {
    const tied = play(initialState(EMPTY_TAB), ...fret(5), right, ...fret(5), { type: "technique", technique: "tie" })
    expect(bars(tied)).toEqual(["4:5/1 4:-/1"])
    expect(bars(play(tied, ...fret(7)))).toEqual(["4:5/1 4:7/1"])
  })
})

describe("moving on", () => {
  test("past a bar's last beat, a bar with room gets a rest of the same length", () => {
    const state = play(initialState(EMPTY_TAB), { type: "duration", duration: 8 }, ...fret(0), right)
    expect(bars(state)).toEqual(["8:0/1 8:r"])
    expect(state.cursor).toMatchObject({ bar: 0, beat: 1 })
  })

  test("past a full last bar, a new bar starts", () => {
    let state = initialState(EMPTY_TAB)
    for (const value of [1, 2, 3, 4]) state = play(state, ...fret(value), right)
    expect(bars(state)).toEqual(["4:1/1 4:2/1 4:3/1 4:4/1", "4:r"])
    expect(state.cursor).toMatchObject({ bar: 1, beat: 0 })
  })

  test("an empty rest at the end makes nothing new", () => {
    const state = play(initialState(EMPTY_TAB), right, right, right)
    expect(bars(state)).toEqual(["4:r"])
  })

  test("a new bar keeps the other tracks readable, with nothing written in them", () => {
    let state = initialState(RIFF)
    state = play(state, { type: "select", bar: 2, beat: 2, string: 6 }, ...fret(5), right)
    const doc = read(state.tex)
    expect(doc.masterBars.length).toBe(4)
    expect(doc.tracks[1]!.staves[0]!.bars.length).toBe(4)
    expect(bars(state, 1)[3]).toBe("_")
    expect(bars(state)[3]).toBe("4:r")
  })

  test("left from a bar's first beat goes to the last beat of the bar before", () => {
    const state = play(initialState(RIFF), { type: "select", bar: 1, beat: 0, string: 1 }, left)
    expect(state.cursor).toMatchObject({ bar: 0, beat: 6 })
  })
})

describe("deleting", () => {
  test("delete takes the note on the cursor's string, then the beat", () => {
    let state = play(initialState(EMPTY_TAB), ...fret(3), right, ...fret(5))
    state = play(state, { type: "delete" })
    expect(bars(state)).toEqual(["4:3/1 4:r"])
    state = play(state, { type: "delete" })
    expect(bars(state)).toEqual(["4:3/1"])
  })

  test("delete in an empty bar takes the bar, but never the last one", () => {
    let state = play(
      initialState(EMPTY_TAB),
      ...fret(1),
      right,
      ...fret(2),
      right,
      ...fret(3),
      right,
      ...fret(4),
      right,
    )
    expect(bars(state)).toHaveLength(2)
    state = play(state, { type: "delete" })
    expect(bars(state)).toEqual(["4:1/1 4:2/1 4:3/1 4:4/1"])
    expect(bars(play(initialState(EMPTY_TAB), { type: "delete" }))).toEqual(["4:r"])
  })

  test("insert puts a rest before the cursor", () => {
    const state = play(initialState(EMPTY_TAB), ...fret(3), { type: "insertBeat" })
    expect(bars(state)).toEqual(["4:r 4:3/1"])
  })
})

describe("rhythm", () => {
  test("shorter and longer step through the note values and stop at the ends", () => {
    const start = initialState(EMPTY_TAB)
    const shorter: TabCommand = { type: "shorter" }
    const longer: TabCommand = { type: "longer" }
    expect(bars(play(start, shorter))).toEqual(["8:r"])
    expect(bars(play(start, shorter, shorter, shorter, shorter, shorter, shorter))).toEqual(["64:r"])
    expect(bars(play(start, longer, longer, longer))).toEqual(["1:r"])
  })

  test("dot and triplet toggle", () => {
    const start = play(initialState(EMPTY_TAB), ...fret(2))
    expect(bars(play(start, { type: "dot" }))).toEqual(["4.:2/1"])
    expect(bars(play(start, { type: "dot" }, { type: "dot" }))).toEqual(["4:2/1"])
    expect(bars(play(start, { type: "triplet" }))).toEqual(["4t:2/1"])
    expect(bars(play(start, { type: "triplet" }, { type: "triplet" }))).toEqual(["4:2/1"])
  })

  test("rest clears the beat's notes", () => {
    const state = play(initialState(EMPTY_TAB), ...fret(2), down, ...fret(3), { type: "rest" })
    expect(bars(state)).toEqual(["4:r"])
  })
})

describe("techniques", () => {
  const techniques: ReadonlyArray<Technique> = ["slide", "bend", "vibrato", "palmMute", "dead", "harmonic", "tie"]
  test.each(techniques)("%s toggles on the note under the cursor and back off", (technique) => {
    // Notes before and after on the same string, which a tie and a slide need.
    const start = play(initialState(EMPTY_TAB), ...fret(5), right, ...fret(5), right, ...fret(7), left)
    const on = play(start, { type: "technique", technique })
    expect(positionOf(on)!.techniques.has(technique)).toBe(true)
    const off = play(on, { type: "technique", technique })
    expect(positionOf(off)!.techniques.has(technique)).toBe(false)
    expect(off.tex).toBe(start.tex)
  })

  test.each<Technique>(["hammer", "slide", "tie"])(
    "a %s with no note to join on the string does not hold",
    (technique) => {
      const lone = play(initialState(EMPTY_TAB), ...fret(5))
      expect(play(lone, { type: "technique", technique }).tex).toBe(lone.tex)
    },
  )

  test("a hammer-on holds when the next note is on the same string", () => {
    const state = play(initialState(EMPTY_TAB), ...fret(5), right, ...fret(7), left, {
      type: "technique",
      technique: "hammer",
    })
    expect(positionOf(state)!.techniques.has("hammer")).toBe(true)
  })

  test("a bend is a full step", () => {
    const state = play(initialState(EMPTY_TAB), ...fret(7), { type: "technique", technique: "bend" })
    const note = tabStaff(read(state.tex), 0)!.bars[0]!.voices[0]!.beats[0]!.notes[0]!
    expect(note.bendType).toBe(model.BendType.Bend)
    expect(Math.max(...note.bendPoints!.map((point) => point.value))).toBe(4)
  })

  test("a technique with no note under the cursor changes nothing", () => {
    const start = play(initialState(EMPTY_TAB), ...fret(5), down)
    expect(play(start, { type: "technique", technique: "vibrato" }).tex).toBe(start.tex)
  })
})

describe("the position", () => {
  test("names the string, the note value and the fret", () => {
    const state = play(initialState(EMPTY_TAB), down, down, down, down, { type: "duration", duration: 16 }, ...fret(3))
    expect(positionOf(state)).toMatchObject({ string: 5, stringName: "A2", duration: 16, fret: 3, rest: false })
  })
})

describe("bar lengths", () => {
  test("a bar too long is marked; the last bar and a pickup may be short", () => {
    const tex = String.raw`\track "G" \staff {tabs} \ts (4 4) 0.1.2 | 0.1.1 0.1.4 | 0.1.2 | 0.1.4`
    expect(barsOffLength(initialState(tex))).toEqual([
      { bar: 1, ticks: 4800, expected: 3840 },
      { bar: 2, ticks: 1920, expected: 3840 },
    ])
  })
})

describe("any sequence of commands", () => {
  const seeded = (seed: number) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32
  const commands = (random: () => number, atMs: number): TabCommand => {
    const pick = <T>(items: ReadonlyArray<T>): T => items[Math.floor(random() * items.length)]!
    return pick<TabCommand>([
      right,
      right,
      left,
      down,
      { type: "string", by: -1 },
      { type: "digit", digit: Math.floor(random() * 10), atMs },
      { type: "digit", digit: Math.floor(random() * 10), atMs },
      { type: "delete" },
      { type: "insertBeat" },
      { type: "shorter" },
      { type: "longer" },
      { type: "dot" },
      { type: "triplet" },
      { type: "rest" },
      {
        type: "technique",
        technique: pick<Technique>(["hammer", "slide", "bend", "vibrato", "palmMute", "dead", "tie", "harmonic"]),
      },
      {
        type: "select",
        bar: Math.floor(random() * 5),
        beat: Math.floor(random() * 6),
        string: Math.floor(random() * 8),
      },
    ])
  }

  test("leaves a text that reads, normalized, with the cursor inside the score", () => {
    for (let run = 0; run < 40; run++) {
      const random = seeded(run + 1)
      let state = initialState(run % 2 === 0 ? EMPTY_TAB : RIFF)
      for (let step = 0; step < 40; step++) {
        state = applyCommand(state, commands(random, step * 300))
        const staff = tabStaff(read(state.tex), 0)!
        const { cursor } = state
        expect(cursor.bar).toBeLessThan(staff.bars.length)
        expect(cursor.beat).toBeLessThan(staff.bars[cursor.bar]!.voices[0]!.beats.length)
        expect(cursor.string).toBeGreaterThanOrEqual(1)
        expect(cursor.string).toBeLessThanOrEqual(staff.tuning.length)
      }
      expect(normalize(state.tex)).toBe(state.tex)
      if (run % 2 === 1) expect(read(state.tex).tracks[1]!.name).toBe("Bass")
    }
  }, 60_000)
})
