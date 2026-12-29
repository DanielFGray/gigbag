import { describe, expect, test } from "bun:test"
import { exporter, model, Settings } from "@coderline/alphatab"
import {
  canEditAsTab,
  EMPTY_TAB,
  JOIN_DIGITS_MS,
  read,
  tabStaff,
  EntrySession,
  type EntryAction,
} from "./entry-session.ts"
import { copyBar } from "./commands.ts"
import { openScore, saveScore } from "./score-io.ts"
import { TECHNIQUE_NAMES, type Technique } from "./tab-techniques.ts"

/** A text as the exporter writes it once read back. */
const reread = (tex: string): string => new exporter.AlphaTexExporter().exportToString(read(tex), new Settings())

/** Applies the actions in order, to the same session. */
const play = (session: EntrySession, ...actions: Array<EntryAction>): EntrySession => {
  for (const action of actions) session.apply(action)
  return session
}

/** A new session on a text. */
const open = (tex: string): EntrySession => new EntrySession(read(tex))

/** Types a fret as its digits, far enough apart in time from anything before. */
let clock = 0
const fret = (value: number): Array<EntryAction> => {
  clock += 10_000
  return String(value)
    .split("")
    .map((digit, i) => ({ type: "digit", digit: Number(digit), atMs: clock + i * 100 }))
}

const right: EntryAction = { type: "move", by: 1 }
const left: EntryAction = { type: "move", by: -1 }
const down: EntryAction = { type: "row", by: 1 }

/** Each bar of the edited track's tab staff, as "duration:fret/tabString+…" per beat, "r" for a rest. */
function bars(session: EntrySession, track = 0): Array<string> {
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
    const state = play(open(RIFF), { type: "select", bar: 2, beat: 2, row: 6 }, ...fret(5), right)
    const doc = read(state.tex())
    expect(doc.masterBars.length).toBe(4)
    expect(doc.tracks[1]!.staves[0]!.bars.length).toBe(4)
    expect(bars(state, 1)[3]).toBe("1:r")
    expect(bars(state)[3]).toBe("4:r")
  })

  test("left from a bar's first beat goes to the last beat of the bar before", () => {
    const state = play(open(RIFF), { type: "select", bar: 1, beat: 0, row: 1 }, left)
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
    const shorter: EntryAction = { type: "shorter" }
    const longer: EntryAction = { type: "longer" }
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
  const undo: EntryAction = { type: "undo" }
  const redo: EntryAction = { type: "redo" }

  test("undo takes back one edit and puts the cursor where it was made from", () => {
    const session = play(open(EMPTY_TAB), ...fret(3), right, ...fret(5), down, down)
    play(session, undo)
    expect(bars(session)).toEqual(["4:3/1 4:r"])
    expect(session.cursor).toMatchObject({ beat: 1, row: 1 })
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
    expect(state.position()).toMatchObject({ row: 5, rowName: "A2", duration: 16, fret: 3, rest: false })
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
  const actions = (random: () => number, atMs: number): EntryAction => {
    const pick = <T>(items: ReadonlyArray<T>): T => items[Math.floor(random() * items.length)]!
    return pick<EntryAction>([
      right,
      right,
      left,
      down,
      { type: "row", by: -1 },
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
        row: Math.floor(random() * 8),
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
        expect(cursor.row).toBeGreaterThanOrEqual(1)
        expect(cursor.row).toBeLessThanOrEqual(staff.tuning.length)
      }
      const text = session.tex()
      expect(reread(text)).toBe(text)
      if (run % 2 === 1) expect(read(text).tracks[1]!.name).toBe("Bass")
      while (session.apply({ type: "undo" }));
      expect(session.tex()).toBe(before)
    }
  }, 60_000)
})

const DRUMS = String.raw`\track "Drums" \instrument percussion \articulation defaults
\ts 4 4 (kickhit hihatclosed).4 snarehit.4 r.2 | r.1`

/** Each bar of a drum track as the names of the pieces on each beat, "r" for a rest. */
function hits(session: EntrySession): Array<string> {
  const track = read(session.tex()).tracks[0]!
  const names: Record<number, string> = { 35: "kick", 38: "snare", 42: "hat", 49: "crash" }
  return track.staves[0]!.bars.map((bar) =>
    bar.voices[0]!.beats.map((beat) => {
      const pieces = beat.notes.map((note) => names[track.percussionArticulations[note.percussionArticulation]!.id])
      return pieces.sort().join("+") || "r"
    }).join(" "),
  )
}

const rowNamed = (session: EntrySession, name: string): number => session.rows.findIndex((row) => row.name === name) + 1

const at = (bar: number, beat: number, row: number): EntryAction => ({ type: "select", bar, beat, row })

describe("drum entry", () => {
  test("a piece goes on the beat, stacks with the others there, and comes off again", () => {
    const session = open(DRUMS)
    const snare = rowNamed(session, "Snare")
    const kick = rowNamed(session, "Kick")
    play(session, at(0, 2, 1), { type: "hit", row: snare }, { type: "hit", row: kick })
    expect(hits(session)[0]).toBe("hat+kick snare kick+snare")
    play(session, { type: "hit", row: snare })
    expect(hits(session)[0]).toBe("hat+kick snare kick")
    play(session, { type: "undo" }, { type: "undo" }, { type: "undo" })
    expect(hits(session)[0]).toBe("hat+kick snare r")
  })

  test("a piece the file plays sits among the kit's rows by where it is drawn", () => {
    const session = open(
      String.raw`\track "D" \instrument percussion \articulation defaults \articulation "High tom" 50 "High tom".4 r.2. |`,
    )
    expect(session.rows.map((row) => row.name)).toEqual([
      "Crash",
      "Hi-hat",
      "Open hat",
      "Ride",
      "High tom",
      "Tom 1",
      "Snare",
      "Tom 2",
      "Floor tom",
      "Kick",
      "Hat pedal",
    ])
  })

  test("every piece a file can play has a row name of its own", () => {
    // The General MIDI and Guitar Pro articulation numbers alphaTab knows.
    const ids = [
      ...[29, 30, 31, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55],
      ...[56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81],
      ...[82, 83, 84, 85, 86, 87, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108],
      ...[109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 122, 123, 124, 125, 126, 127],
    ]
    const declared = ids.map((id) => String.raw`\articulation z${id} ${id}`).join(" ")
    const session = open(
      String.raw`\track "D" \instrument percussion ${declared} ${ids.map((id) => `z${id}.4`).join(" ")} |`,
    )
    const names = session.rows.map((row) => row.name)
    expect(names).toHaveLength(ids.length)
    expect(new Set(names).size).toBe(ids.length)
    // A number on the end would mean a piece without a name, told apart only by its number.
    expect(names.filter((name) => / \d{2,}$/.test(name))).toEqual([])
    for (const name of ["Snare", "Side stick", "Rim shot", "Ride", "Ride bell", "Half-open hat"]) {
      expect(names).toContain(name)
    }
  })

  test("a hit can be a ghost note or accented, but takes no guitar technique and no fret", () => {
    const session = open(DRUMS)
    play(session, at(0, 1, rowNamed(session, "Snare")))
    const before = session.tex()
    expect(session.apply({ type: "technique", technique: "palmMute" })).toBe(false)
    expect(session.apply({ type: "fret", fret: 3 })).toBe(false)
    expect(session.apply({ type: "digit", digit: 3, atMs: 1 })).toBe(false)
    expect(session.tex()).toBe(before)
    play(session, { type: "technique", technique: "ghost" }, { type: "technique", technique: "accent" })
    expect([...session.position().techniques].sort()).toEqual(["accent", "ghost"])
  })
})

describe("moving a note", () => {
  test("to another beat and string keeps the fret and takes the place of a note there", () => {
    const session = open(String.raw`\track "G" \staff {tabs} \tuning e4 b3 g3 d3 a2 e2 \ts 4 4 3.3.4 (5.3 7.2).4 r.2`)
    play(session, at(0, 0, 3), { type: "moveNote", to: { bar: 0, beat: 1, row: 2 } })
    expect(bars(session)).toEqual(["4:r 4:3/2+5/3 2:r"])
    expect(session.cursor).toMatchObject({ beat: 1, row: 2 })
    play(session, { type: "undo" })
    expect(bars(session)).toEqual(["4:3/3 4:5/3+7/2 2:r"])
  })

  test("a drum hit moves to another beat as the same piece", () => {
    const session = open(DRUMS)
    const snare = rowNamed(session, "Snare")
    play(session, at(0, 1, snare), { type: "moveNote", to: { bar: 0, beat: 2, row: snare } })
    expect(hits(session)[0]).toBe("hat+kick r snare")
  })
})

/** What ties, slides and slurs join, by note, in a score's first bar. */
function links(score: model.Score): Array<string> {
  return score.tracks[0]!.staves[0]!.bars[0]!.voices[0]!.beats.flatMap((beat, i) =>
    beat.notes.flatMap((note) =>
      (["tieOrigin", "tieDestination", "slideOrigin", "slideTarget", "slurOrigin", "slurDestination"] as const)
        .filter((link) => note[link])
        .map((link) => `${i}.${link}`)
        .concat(note.isTieDestination ? [`${i}.tied`] : [], note.isSlurDestination ? [`${i}.slurred`] : []),
    ),
  )
}

describe("moving a note that is joined to another", () => {
  const GUITAR = String.raw`\track "G" \staff {tabs} \tuning e4 b3 g3 d3 a2 e2 \ts 4 4 `
  const joins = {
    tie: "3.3.4 -.3.4 r.4 r.4",
    slide: "3.3{ss}.4 5.3.4 r.4 r.4",
    slur: "3.3{slur a}.4 5.3{slur a}.4 r.4 r.4",
  }
  const moves = [
    { note: "first", from: 0, to: { bar: 0, beat: 2, row: 2 } },
    { note: "first", from: 0, to: { bar: 0, beat: 0, row: 2 } },
    { note: "second", from: 1, to: { bar: 0, beat: 2, row: 2 } },
    { note: "second", from: 1, to: { bar: 0, beat: 1, row: 2 } },
  ]
  for (const [kind, tex] of Object.entries(joins)) {
    for (const move of moves) {
      test(`the ${move.note} of a ${kind}, to beat ${move.to.beat + 1} on another string`, () => {
        const session = open(GUITAR + tex)
        const joined = links(session.score)
        expect(joined).not.toEqual([])
        play(session, at(0, move.from, 3), { type: "moveNote", to: move.to })
        expect(links(session.score)).toEqual([])
        const saved = saveScore(session.score, "gp7", "joined.gp")
        expect(links(openScore(saved.name, saved.bytes).score)).toEqual([])
        play(session, { type: "copyBar" }, { type: "pasteBar" }, { type: "undo" }, { type: "undo" })
        expect(links(session.score)).toEqual(joined)
      })
    }
  }
})

describe("bars and dynamics", () => {
  test("a pasted bar is a new bar after the cursor's, with the copied beats", () => {
    const session = open(
      String.raw`\track "G" \staff {tabs} \tuning e4 b3 g3 d3 a2 e2 \ts 3 4 3.3{h}.4 5.3.4 r.4 | 1.1.2 {d}`,
    )
    expect(session.apply({ type: "pasteBar" })).toBe(false)
    play(session, { type: "copyBar" }, at(1, 0, 1), { type: "pasteBar" })
    expect(bars(session)).toEqual(["4:3/3 4:5/3 4:r", "2.:1/1", "4:3/3 4:5/3 4:r"])
    expect(session.cursor).toMatchObject({ bar: 2, beat: 0 })
    // The paste is its own notes: changing one leaves the bar it came from.
    play(session, at(2, 0, 3), { type: "fret", fret: 9 })
    expect(bars(session)[0]).toBe("4:3/3 4:5/3 4:r")
    play(session, { type: "undo" }, { type: "undo" })
    expect(bars(session)).toEqual(["4:3/3 4:5/3 4:r", "2.:1/1"])
  })

  test("a bar keeps a drum piece that an undo took out of the track since it was copied", () => {
    const session = open(DRUMS)
    play(session, at(1, 0, 1), { type: "hit", row: rowNamed(session, "Crash") }, { type: "copyBar" })
    play(session, { type: "undo" }, { type: "pasteBar" })
    expect(hits(session)).toEqual(["hat+kick snare r", "r", "crash"])
  })

  test("a bar can be added after the cursor's and deleted, but not the last one", () => {
    const session = open(DRUMS)
    play(session, { type: "insertBar" })
    expect(hits(session)).toEqual(["hat+kick snare r", "r", "r"])
    play(session, { type: "deleteBar" }, at(0, 0, 1), { type: "deleteBar" })
    expect(hits(session)).toEqual(["r"])
    expect(session.apply({ type: "deleteBar" })).toBe(false)
  })

  test("a beat's dynamics are written to the text", () => {
    const session = open(DRUMS)
    play(session, { type: "dynamics", dynamics: model.DynamicValue.PP })
    const beat = read(session.tex()).tracks[0]!.staves[0]!.bars[0]!.voices[0]!.beats[0]!
    expect(beat.dynamics).toBe(model.DynamicValue.PP)
  })
})

describe("writing a copied bar", () => {
  /** A draft of two bars whose chord is tied over the bar line. */
  const draft = read(String.raw`\staff {tabs} \tuning e4 b3 g3 d3 a2 e2 \ts 4 4
    r.2 r.4 (0.5 2.4).4{ch "A5"} | (0.5{t} 2.4{t}).4 r.4 r.2`)
  const accept = (bar: number, drafted: number): EntryAction => ({
    type: "writeBar",
    bar,
    copy: copyBar(tabStaff(draft, 0)!.bars[drafted]!),
  })
  const empty = String.raw`\staff {tabs} \tuning e4 b3 g3 d3 a2 e2 \ts 4 4 r.1 | r.1 | r.1`
  const chordsOf = (session: EntrySession) =>
    tabStaff(session.score, 0)!.bars.flatMap((bar) =>
      bar.voices[0]!.beats.flatMap((beat) => (beat.chord ? [beat.chord.name] : [])),
    )

  test("replaces the bar with its chord names, and undo gives the score back", () => {
    const session = open(empty)
    const before = session.tex()

    expect(session.apply(accept(1, 0))).toBe(true)
    expect(bars(session)).toEqual(["1:r", "2:r 4:r 4:0/5+2/4", "1:r"])
    expect(chordsOf(session)).toEqual(["A5"])
    expect(session.cursor.bar).toBe(1)

    session.apply({ type: "undo" })
    expect(session.tex()).toBe(before)
  })

  test.each([
    ["in order", [0, 1]],
    ["the later bar first", [1, 0]],
  ])("ties over the bar line when the bars are written %s", (_, order) => {
    const session = open(empty)

    for (const bar of order) session.apply(accept(bar, bar))

    expect(bars(session).slice(0, 2)).toEqual(["2:r 4:r 4:0/5+2/4", "4:-/4+-/5 4:r 2:r"])
  })

  test("strikes a tied note where the bar before does not hold it", () => {
    const session = open(String.raw`\staff {tabs} \tuning e4 b3 g3 d3 a2 e2 \ts 4 4 5.5.1 | r.1`)

    session.apply(accept(1, 1))

    expect(bars(session)[1]).toBe("4:0/5+2/4 4:r 2:r")
  })

  test.each([
    ["ends without the note", 1],
    ["holds the note and does not tie it on", 0],
  ])("breaks the tie into the next bar when the bar written over it %s", (_, drafted) => {
    const other = read(String.raw`\staff {tabs} \tuning e4 b3 g3 d3 a2 e2 \ts 4 4 r.2 r.4 (0.5 2.4).4 | 7.5.4 r.4 r.2`)
    const session = open(empty)
    play(session, accept(0, 0), accept(1, 1))

    session.apply({ type: "writeBar", bar: 0, copy: copyBar(tabStaff(other, 0)!.bars[drafted]!) })

    expect(bars(session)[1]).toBe("4:0/5+2/4 4:r 2:r")
  })

  test("keeps the track's instrument changes and brings none of the copy's", () => {
    const session = open(
      String.raw`\track "G" \instrument acousticguitarsteel \staff {tabs} \tuning e4 b3 g3 d3 a2 e2 \ts 4 4 r.1 | r.2 r.2{instrument 30}`,
    )
    const instruments = () =>
      tabStaff(read(session.tex()), 0)!.bars.map((bar) =>
        bar.voices[0]!.beats.flatMap((beat) =>
          beat.automations.filter((a) => a.type === model.AutomationType.Instrument).map((a) => a.value),
        ),
      )

    // The draft's first bar, which carries its default instrument, goes into the later bar.
    play(session, accept(1, 0), accept(0, 1))

    expect(instruments()).toEqual([[25], [30]])
  })

  test("refuses a bar of another time signature", () => {
    const session = open(String.raw`\staff {tabs} \tuning e4 b3 g3 d3 a2 e2 \ts 3 4 r.2{d}`)

    expect(() => session.apply(accept(0, 0))).toThrow("time signature")
  })
})
