/**
 * Chord-chart practice (docs/design/chord-practice.md): which chords of a
 * lyrics chart sounded in what a player played, and when. A chart writes
 * chords and often no rhythm, so what is checked is each chord change, either
 * at the player's own pace (`followChords`) or against a click, where the
 * chart's bar lines say which beat each change is due (`timeChords`).
 */
import { ChordProParser } from "chordsheetjs"
import { clickOptionsOfTimeSignature } from "../click/timing.ts"
import { isBarMark } from "./bar-mark.ts"
import type { ChartItem, ChartLine } from "./lyrics.ts"
import { filteredPitches } from "./onset-pitches.ts"
import type { PitchNote } from "./pitch-notes.ts"
import { SOUNDS_THROUGH_MS } from "./score-pitch.ts"
import { spell, type Spelling } from "./spelling.ts"

/** One chord the player has to change to. */
export interface ChordChange {
  /** The chord as the chart shows it. */
  readonly chord: string
  readonly spelling: Spelling
  /** Where the chord is written, in the chart's anchor text (see doc.ts). */
  readonly start: number
  readonly end: number
}

export interface ChordPractice {
  /** The chords in playing order; a chord written again before another is one change. */
  readonly changes: ReadonlyArray<ChordChange>
  /**
   * The click beat each change is due on, counted from the chart's first bar;
   * null when a line with chords or words writes no bar lines, so the chart
   * does not say when its chords fall.
   */
  readonly beats: ReadonlyArray<number> | null
}

/** A change heard against the click. */
export interface TimedChord {
  readonly atMs: number
  /** `atMs` minus the time the change was due: negative is early. */
  readonly offsetMs: number
}

/**
 * The click a chart asks for: its `{tempo}` as clicks a minute, or null, and
 * the clicks in a bar of its `{time}`, 4/4 when it writes none.
 */
export function chartClick(source: string): { readonly bpm: number | null; readonly beatsPerBar: number } {
  const song = new ChordProParser().parse(source)
  const bpm = Number(song.tempo)
  const meter = /^(\d+)\/(\d+)$/.exec(String(song.time ?? "").trim())
  const [numerator, denominator] = meter ? [Number(meter[1]), Number(meter[2])] : [4, 4]
  return {
    bpm: bpm > 0 ? bpm : null,
    beatsPerBar: clickOptionsOfTimeSignature(
      numerator > 0 && denominator > 0 ? { numerator, denominator } : { numerator: 4, denominator: 4 },
    ).beatsPerBar,
  }
}

type Token = { readonly text: string; readonly start: number; readonly end: number }

/** `x2`, `(x3)`: the line is played that many times. */
const REPEAT = /^\(?x(\d+)\)?$/

/**
 * The most a chart may hold with its repeats played out, which bounds the work
 * of grading: each chord, beat slash and empty bar counts one, and so does a
 * line without any. Ten minutes of 4/4 at 200 bpm with every beat written fits.
 */
const MAX_CHART_SLOTS = 2_000

/**
 * The chord changes of a drawn chart (`renderLyrics`, so in the key shown).
 * A bar's chords share it evenly; in a bar with beat slashes, each chord or
 * slash is one beat. N.C. and names that spell no chord ask for nothing.
 *
 * Throws a RangeError for a chart too long to practise once its repeats
 * (`x2`) are played out, so guard the call on a chart a person pasted.
 */
export function chordPractice(lines: ReadonlyArray<ChartLine>, beatsPerBar: number): ChordPractice {
  const changes: Array<ChordChange> = []
  const beats: Array<number> = []
  let barred = true
  let barStart = 0
  let expanded = 0
  for (const line of lines) {
    const pairs = line.filter((item): item is ChartItem & { kind: "pair" } => item.kind === "pair")
    const written: Array<Token> = pairs.flatMap(({ chord, start, end }) =>
      chord
        .split(/\s+/)
        .filter(Boolean)
        .map((text) => ({ text, start, end })),
    )
    const tokens = written.filter((token) => !REPEAT.test(token.text))
    const barLines = tokens.filter((token) => isBarMark(token.text) && token.text !== "/")
    const sung = pairs.some((pair) => pair.lyric.trim() !== "")
    if (barLines.length === 0 && (sung || tokens.length > 0)) barred = false
    const times = written.reduce((most, token) => Math.max(most, Number(REPEAT.exec(token.text)?.[1] ?? 1)), 1)
    const bars = barsOf(tokens)
    expanded +=
      times *
      Math.max(
        1,
        bars.reduce((sum, bar) => sum + Math.max(1, bar.length), 0),
      )
    if (expanded > MAX_CHART_SLOTS) {
      throw new RangeError(
        `The chart is too long to practise: over ${MAX_CHART_SLOTS} chords and beats with its repeats`,
      )
    }
    for (let time = 0; time < times; time++) {
      for (const bar of bars) {
        const slashed = bar.some((token) => token.text === "/")
        const slots = slashed ? Math.max(beatsPerBar, bar.length) : bar.length
        bar.forEach((token, i) => {
          const spelling = spell(token.text)
          if (spelling === null || changes.at(-1)?.chord === token.text) return
          changes.push({ chord: token.text, spelling, start: token.start, end: token.end })
          beats.push(barStart + (i * beatsPerBar) / slots)
        })
        barStart += beatsPerBar
      }
    }
  }
  return { changes, beats: barred ? beats : null }
}

/**
 * A line's tokens split at its bar lines. What lies before the first line or
 * after the last is a bar only when it holds something; between two lines even
 * an empty cell is a bar, in which the chord before it is held.
 */
function barsOf(tokens: ReadonlyArray<Token>): ReadonlyArray<ReadonlyArray<Token>> {
  const bars: Array<Array<Token>> = [[]]
  for (const token of tokens) {
    if (isBarMark(token.text) && token.text !== "/") bars.push([])
    else bars.at(-1)!.push(token)
  }
  if (bars[0]!.length === 0) bars.shift()
  if (bars.at(-1)?.length === 0) bars.pop()
  return bars
}

/** Notes that start this close after a strum's first note belong to it. */
const STRUM_MS = 120

/** What sounds at one strum, ringing notes included. */
type Strum = {
  readonly atMs: number
  /** The lowest pitch sounding. */
  readonly lowest: number
  /** The pitch classes played: basic-pitch's overtone and stray notes are left out (`onsetPitches`). */
  readonly heard: ReadonlySet<number>
}

function strumsOf(notes: ReadonlyArray<PitchNote>): ReadonlyArray<Strum> {
  const inOrder = [...notes].sort((a, b) => a.atMs - b.atMs)
  const groups: Array<{ readonly atMs: number; readonly notes: Array<PitchNote> }> = []
  for (const note of inOrder) {
    const last = groups.at(-1)
    if (last && note.atMs - last.atMs <= STRUM_MS) last.notes.push(note)
    else groups.push({ atMs: note.atMs, notes: [note] })
  }
  let ringing: Array<PitchNote> = []
  return groups.map((group) => {
    ringing = ringing.filter((note) => note.atMs + note.durationMs >= group.atMs + SOUNDS_THROUGH_MS)
    const pitches = new Set(filteredPitches(group.notes, false))
    ringing.push(...group.notes.filter((note) => pitches.has(note.pitch)))
    const lowest = Math.min(...ringing.map((note) => note.pitch))
    return { atMs: group.atMs, lowest, heard: new Set(ringing.map((note) => note.pitch % 12)) }
  })
}

/**
 * Whether a strum names the chord: the root and the notes that set it apart
 * all sound, in any octave, and the lowest note sounding is one of the chord's
 * own, or for a slash chord its bass. Without that last rule an Am would pass
 * for C, which it holds. Ringing notes count, since a note basic-pitch hears
 * struck again while the rest ring is not a chord of its own.
 */
function names({ lowest, heard }: Strum, chord: Spelling): boolean {
  const bass = lowest % 12
  const fits =
    chord.bass === chord.root ? chord.required.includes(bass) || chord.optional.includes(bass) : bass === chord.bass
  return fits && chord.required.every((pitchClass) => heard.has(pitchClass))
}

/** How much a chord's name says: the notes it requires, a slash bass counting over none. */
const detail = (chord: Spelling) => chord.required.length + (chord.bass === chord.root ? 0 : 0.5)

/**
 * For each change, the strums the player changed to it on. A strum is taken
 * for the chart's chords that say most about it, so a D7 is not also a D, and
 * a change is where a strum is taken for a chord the one before was not. The
 * strums are read once for each different chord, however often it is written.
 */
function changesTo(
  changes: ReadonlyArray<ChordChange>,
  strums: ReadonlyArray<Strum>,
): ReadonlyArray<ReadonlyArray<boolean>> {
  const chart = [...new Map(changes.map((change) => [change.chord, change.spelling]))]
  const most = strums.map((strum) =>
    chart.reduce((best, [, chord]) => (names(strum, chord) ? Math.max(best, detail(chord)) : best), 0),
  )
  const starts = new Map(
    chart.map(([name, spelling]) => {
      const taken = strums.map((strum, j) => detail(spelling) === most[j] && names(strum, spelling))
      return [name, taken.map((is, j) => is && taken[j - 1] !== true)]
    }),
  )
  return changes.map((change) => starts.get(change.chord)!)
}

/**
 * Practice at the player's own pace: when each change was heard, in the notes'
 * time, or null for a chord missed or played wrong. The changes are matched in
 * chart order, as many as can be, each at the earliest place that allows it.
 * `notes` are what basic-pitch heard (`transcribeAudio`).
 */
export function followChords(
  changes: ReadonlyArray<ChordChange>,
  notes: ReadonlyArray<PitchNote>,
): ReadonlyArray<number | null> {
  return matchChanges(changes, strumsOf(notes), () => 0)
}

/**
 * Match the most changes in order, then minimize the total normalized timing
 * error (each eligible pair costs less than one). On ties use the earliest
 * strum, then the earliest chart change.
 */
function matchChanges(
  changes: ReadonlyArray<ChordChange>,
  strums: ReadonlyArray<Strum>,
  cost: (i: number, atMs: number) => number,
): ReadonlyArray<number | null> {
  const starts = changesTo(changes, strums)
  const reward = Math.min(changes.length, strums.length) + 1
  const pairValue = (i: number, j: number) => (starts[i]![j] ? reward - cost(i, strums[j]!.atMs) : -Infinity)
  const most = Array.from({ length: changes.length + 1 }, () => new Float64Array(strums.length + 1))
  for (let i = changes.length - 1; i >= 0; i--) {
    for (let j = strums.length - 1; j >= 0; j--) {
      most[i]![j] = Math.max(pairValue(i, j) + most[i + 1]![j + 1]!, most[i + 1]![j]!, most[i]![j + 1]!)
    }
  }
  const heard = Array<number | null>(changes.length).fill(null)
  let from = 0
  for (let j = 0; j < strums.length && most[from]![j]! > 0; j++) {
    const target = most[from]![j]!
    for (let i = from; i < changes.length; i++) {
      if (pairValue(i, j) + most[i + 1]![j + 1]! !== target) continue
      heard[i] = strums[j]!.atMs
      from = i + 1
      break
    }
  }
  return heard
}

/** The furthest from its beat a change is still taken for that change. */
const REACH_BEATS = 4

/**
 * Rehearsal along a click: when each change was heard and how far from its
 * beat, or null for a chord missed or played wrong. A change is looked for
 * within four beats of its own, between the beats of the changes either side.
 * As many are matched in chart order as can be, with the least total timing
 * error. `beats` are `chordPractice`'s, `bpm` the click's, and `notes` are on
 * the click's clock (`transcribeTake`), where 0 is the chart's first beat.
 */
export function timeChords(
  changes: ReadonlyArray<ChordChange>,
  beats: ReadonlyArray<number>,
  notes: ReadonlyArray<PitchNote>,
  bpm: number,
): ReadonlyArray<TimedChord | null> {
  const beatMs = 60_000 / bpm
  const due = beats.map((beat) => beat * beatMs)
  const reach = REACH_BEATS * beatMs
  const heard = matchChanges(changes, strumsOf(notes), (i, atMs) => {
    const dueMs = due[i]!
    const after = Math.max(due[i - 1] ?? -Infinity, dueMs - reach)
    const before = Math.min(due[i + 1] ?? Infinity, dueMs + reach)
    return atMs > after && atMs < before ? Math.abs(atMs - dueMs) / reach : Infinity
  })
  return heard.map((atMs, i) => (atMs === null ? null : { atMs, offsetMs: atMs - due[i]! }))
}
