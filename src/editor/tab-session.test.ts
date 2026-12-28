import { describe, expect, test } from "bun:test"
import { exporter, Settings } from "@coderline/alphatab"
import { canEditAsTab, EMPTY_TAB, JOIN_DIGITS_MS, read, tabStaff, TabSession, type TabAction } from "./tab-session.ts"
import { TECHNIQUE_NAMES, type Technique } from "./tab-techniques.ts"

/** A text as the exporter writes it once read back. */
const reread = (tex: string): string => new exporter.AlphaTexExporter().exportToString(read(tex), new Settings())

/** Applies the actions in order, to the same session. */
const play = (session: TabSession, ...actions: Array<TabAction>): TabSession => {
  for (const action of actions) session.apply(action)
  return session
}

/** A new session on a text. */
const open = (tex: string): TabSession => new TabSession(tex)

/** Types a fret as its digits, far enough apart in time from anything before. */
let clock = 0
const fret = (value: number): Array<TabAction> => {
  clock += 10_000
  return String(value)
    .split("")
    .map((digit, i) => ({ type: "digit", digit: Number(digit), atMs: clock + i * 100 }))
}

const right: TabAction = { type: "move", by: 1 }
const left: TabAction = { type: "move", by: -1 }
const down: TabAction = { type: "string", by: 1 }

/** Each bar of the edited track's tab staff, as "duration:fret/tabString+…" per beat, "r" for a rest. */
function bars(session: TabSession, track = 0): Array<string> {
  const staff = tabStaff(read(session.tex()), track)!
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
  test("a session's text reads back to itself", () => {
    const text = open(RIFF).tex()
    expect(reread(text)).toBe(text)
  })

  test("an edit taken back leaves the text as it was", () => {
    const session = open(RIFF)
    const before = session.tex()
    play(session, { type: "dot" }, { type: "dot" })
    expect(session.tex()).toBe(before)
  })

  test("moving the cursor changes nothing", () => {
    const session = open(RIFF)
    const before = session.tex()
    expect([right, right, down, left].map((action) => session.apply(action))).toEqual([false, false, false, false])
    expect(session.tex()).toBe(before)
  })
})

describe("what the editor takes", () => {
  test("a blank text starts as an empty guitar part", () => {
    expect(bars(open("  "))).toEqual(["4:r"])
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
    const state = play(open(EMPTY_TAB), ...fret(3))
    expect(bars(state)).toEqual(["4:3/1"])
    expect(bars(play(state, down, down, down, down, down, ...fret(5)))).toEqual(["4:3/1+5/6"])
  })

  test(`two digits within ${JOIN_DIGITS_MS} ms are one fret`, () => {
    const joined = play(open(EMPTY_TAB), ...fret(12))
    expect(bars(joined)).toEqual(["4:12/1"])
    const apart = play(
      open(EMPTY_TAB),
      { type: "digit", digit: 1, atMs: 0 },
      { type: "digit", digit: 2, atMs: JOIN_DIGITS_MS + 1 },
    )
    expect(bars(apart)).toEqual(["4:2/1"])
  })

  test("a second digit that would pass the highest fret starts a new fret", () => {
    const state = play(open(EMPTY_TAB), { type: "digit", digit: 3, atMs: 0 }, { type: "digit", digit: 5, atMs: 50 })
    expect(bars(state)).toEqual(["4:5/1"])
  })

  test("a move between digits keeps them apart", () => {
    const state = play(open(EMPTY_TAB), { type: "digit", digit: 1, atMs: 0 }, down, {
      type: "digit",
      digit: 2,
      atMs: 50,
    })
    expect(bars(state)).toEqual(["4:1/1+2/2"])
  })

  test("typing over a tied note makes it a fretted note", () => {
    const tied = play(open(EMPTY_TAB), ...fret(5), right, ...fret(5), { type: "technique", technique: "tie" })
    expect(bars(tied)).toEqual(["4:5/1 4:-/1"])
    expect(bars(play(tied, ...fret(7)))).toEqual(["4:5/1 4:7/1"])
  })
})

describe("moving on", () => {
  test("past a bar's last beat, a bar with room gets a rest of the same length", () => {
    const state = play(open(EMPTY_TAB), { type: "duration", duration: 8 }, ...fret(0), right)
    expect(bars(state)).toEqual(["8:0/1 8:r"])
    expect(state.cursor).toMatchObject({ bar: 0, beat: 1 })
  })

  test("past a full last bar, a new bar starts", () => {
    let state = open(EMPTY_TAB)
    for (const value of [1, 2, 3, 4]) state = play(state, ...fret(value), right)
    expect(bars(state)).toEqual(["4:1/1 4:2/1 4:3/1 4:4/1", "4:r"])
    expect(state.cursor).toMatchObject({ bar: 1, beat: 0 })
  })

  test("an empty rest at the end makes nothing new", () => {
    const state = play(open(EMPTY_TAB), right, right, right)
    expect(bars(state)).toEqual(["4:r"])
  })

  test("a new bar puts a rest in the other tracks", () => {
    const state = play(open(RIFF), { type: "select", bar: 2, beat: 2, string: 6 }, ...fret(5), right)
    const doc = read(state.tex())
    expect(doc.masterBars.length).toBe(4)
    expect(doc.tracks[1]!.staves[0]!.bars.length).toBe(4)
    expect(bars(state, 1)[3]).toBe("1:r")
    expect(bars(state)[3]).toBe("4:r")
  })

  test("left from a bar's first beat goes to the last beat of the bar before", () => {
    const state = play(open(RIFF), { type: "select", bar: 1, beat: 0, string: 1 }, left)
    expect(state.cursor).toMatchObject({ bar: 0, beat: 6 })
  })
})

describe("deleting", () => {
  test("delete takes the note on the cursor's string, then the beat", () => {
    let state = play(open(EMPTY_TAB), ...fret(3), right, ...fret(5))
    state = play(state, { type: "delete" })
    expect(bars(state)).toEqual(["4:3/1 4:r"])
    state = play(state, { type: "delete" })
    expect(bars(state)).toEqual(["4:3/1"])
  })

  test("delete in an empty bar takes the bar, but never the last one", () => {
    let state = play(open(EMPTY_TAB), ...fret(1), right, ...fret(2), right, ...fret(3), right, ...fret(4), right)
    expect(bars(state)).toHaveLength(2)
    state = play(state, { type: "delete" })
    expect(bars(state)).toEqual(["4:1/1 4:2/1 4:3/1 4:4/1"])
    expect(bars(play(open(EMPTY_TAB), { type: "delete" }))).toEqual(["4:r"])
  })

  test("insert puts a rest before the cursor", () => {
    const state = play(open(EMPTY_TAB), ...fret(3), { type: "insertBeat" })
    expect(bars(state)).toEqual(["4:r 4:3/1"])
  })
})

describe("rhythm", () => {
  test("shorter and longer step through the note values and stop at the ends", () => {
    const shorter: TabAction = { type: "shorter" }
    const longer: TabAction = { type: "longer" }
    expect(bars(play(open(EMPTY_TAB), shorter))).toEqual(["8:r"])
    expect(bars(play(open(EMPTY_TAB), shorter, shorter, shorter, shorter, shorter, shorter))).toEqual(["64:r"])
    expect(bars(play(open(EMPTY_TAB), longer, longer, longer))).toEqual(["1:r"])
  })

  test("dot and triplet toggle", () => {
    const session = play(open(EMPTY_TAB), ...fret(2))
    expect(bars(play(session, { type: "dot" }))).toEqual(["4.:2/1"])
    expect(bars(play(session, { type: "dot" }))).toEqual(["4:2/1"])
    expect(bars(play(session, { type: "triplet" }))).toEqual(["4t:2/1"])
    expect(bars(play(session, { type: "triplet" }))).toEqual(["4:2/1"])
  })

  test("rest clears the beat's notes", () => {
    const state = play(open(EMPTY_TAB), ...fret(2), down, ...fret(3), { type: "rest" })
    expect(bars(state)).toEqual(["4:r"])
  })
})

describe("techniques", () => {
  const techniques = TECHNIQUE_NAMES.filter((technique) => technique !== "hammer")
  test.each(techniques)("%s toggles on the note under the cursor and back off", (technique) => {
    // Notes before and after on the same string, which a tie and a slide need.
    const session = play(open(EMPTY_TAB), ...fret(5), right, ...fret(5), right, ...fret(7), left)
    const before = session.tex()
    expect(session.apply({ type: "technique", technique })).toBe(true)
    expect(session.position().techniques.has(technique)).toBe(true)
    expect(session.apply({ type: "technique", technique })).toBe(true)
    expect(session.position().techniques.has(technique)).toBe(false)
    expect(session.tex()).toBe(before)
  })

  test.each<Technique>(["hammer", "slide", "tie"])(
    "a %s with no note to join on the string does not hold",
    (technique) => {
      const lone = play(open(EMPTY_TAB), ...fret(5))
      const before = lone.tex()
      expect(lone.apply({ type: "technique", technique })).toBe(false)
      expect(lone.tex()).toBe(before)
    },
  )

  test("a hammer-on holds when the next note is on the same string", () => {
    const state = play(open(EMPTY_TAB), ...fret(5), right, ...fret(7), left, {
      type: "technique",
      technique: "hammer",
    })
    expect(state.position().techniques.has("hammer")).toBe(true)
  })

  test("a technique with no note under the cursor changes nothing", () => {
    const session = play(open(EMPTY_TAB), ...fret(5), down)
    expect(session.apply({ type: "technique", technique: "vibrato" })).toBe(false)
  })
})

describe("undo and redo", () => {
  const undo: TabAction = { type: "undo" }
  const redo: TabAction = { type: "redo" }

  test("undo takes back one edit and puts the cursor where it was made from", () => {
    const session = play(open(EMPTY_TAB), ...fret(3), right, ...fret(5), down, down)
    play(session, undo)
    expect(bars(session)).toEqual(["4:3/1 4:r"])
    expect(session.cursor).toMatchObject({ beat: 1, string: 1 })
    play(session, undo)
    expect(bars(session)).toEqual(["4:3/1"])
    expect(session.cursor).toMatchObject({ beat: 0 })
    play(session, redo, redo)
    expect(bars(session)).toEqual(["4:3/1 4:5/1"])
    expect(session.cursor).toMatchObject({ beat: 1 })
  })

  test("the two digits of one fret are one step", () => {
    const session = play(open(EMPTY_TAB), ...fret(12))
    play(session, undo)
    expect(bars(session)).toEqual(["4:r"])
    expect(session.apply(undo)).toBe(false)
    play(session, redo)
    expect(bars(session)).toEqual(["4:12/1"])
  })

  test("a second digit on a fret that was already there is a step of its own", () => {
    const session = play(open(EMPTY_TAB), ...fret(1))
    play(session, right, left, ...fret(12))
    play(session, undo)
    expect(bars(session)).toEqual(["4:1/1 4:r"])
  })
})

describe("the position", () => {
  test("names the string, the note value and the fret", () => {
    const state = play(open(EMPTY_TAB), down, down, down, down, { type: "duration", duration: 16 }, ...fret(3))
    expect(state.position()).toMatchObject({ string: 5, stringName: "A2", duration: 16, fret: 3, rest: false })
  })
})

describe("bar lengths", () => {
  test("a bar too long is marked; the last bar and a pickup may be short", () => {
    const tex = String.raw`\track "G" \staff {tabs} \ts (4 4) 0.1.2 | 0.1.1 0.1.4 | 0.1.2 | 0.1.4`
    expect(open(tex).barsOffLength()).toEqual([
      { bar: 1, ticks: 4800, expected: 3840 },
      { bar: 2, ticks: 1920, expected: 3840 },
    ])
  })

  test("a grace note takes no room in its bar", () => {
    const full = open(String.raw`\track "G" \staff {tabs} \ts 4 4 3.3.8{gr} 5.3.4 5.3.4 5.3.4 5.3.4 | 5.3.1 | 5.3.1`)
    expect(full.barsOffLength()).toEqual([])
    // With a quarter to spare, moving on from the last beat fills it rather than leaving the bar.
    const room = open(String.raw`\track "G" \staff {tabs} \ts 4 4 3.3.8{gr} 5.3.4 5.3.4 5.3.4 | 5.3.1`)
    play(room, right, right, right, right)
    expect(room.cursor).toMatchObject({ bar: 0, beat: 4 })
    expect(bars(room)[0]).toBe("8:3/3 4:5/3 4:5/3 4:5/3 4:r")
  })
})

describe("any sequence of keys", () => {
  const seeded = (seed: number) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32
  const actions = (random: () => number, atMs: number): TabAction => {
    const pick = <T>(items: ReadonlyArray<T>): T => items[Math.floor(random() * items.length)]!
    return pick<TabAction>([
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
      { type: "undo" },
      { type: "undo" },
      { type: "redo" },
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

  test("leaves a text that reads back to itself, with the cursor inside the score, and undoes to the start", () => {
    for (let run = 0; run < 40; run++) {
      const random = seeded(run + 1)
      const session = open(run % 2 === 0 ? EMPTY_TAB : RIFF)
      const before = session.tex()
      for (let step = 0; step < 40; step++) {
        session.apply(actions(random, step * 300))
        const staff = tabStaff(session.score, 0)!
        const { cursor } = session
        expect(cursor.bar).toBeLessThan(staff.bars.length)
        expect(cursor.beat).toBeLessThan(staff.bars[cursor.bar]!.voices[0]!.beats.length)
        expect(cursor.string).toBeGreaterThanOrEqual(1)
        expect(cursor.string).toBeLessThanOrEqual(staff.tuning.length)
      }
      const text = session.tex()
      expect(reread(text)).toBe(text)
      if (run % 2 === 1) expect(read(text).tracks[1]!.name).toBe("Bass")
      while (session.apply({ type: "undo" }));
      expect(session.tex()).toBe(before)
    }
  }, 60_000)
})
