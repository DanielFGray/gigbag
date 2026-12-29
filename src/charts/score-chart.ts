/**
 * Chords over lyrics from a Guitar Pro score, for the player to correct before
 * it becomes a lyrics chart (docs/adr/0007). Pure: it reads alphaTab's model
 * and nothing else, so the upload form and the tests share it.
 *
 * Chords and lyrics often sit on different tracks, so both are placed on one
 * timeline: the bars in the order they are played (repeats unrolled), and each
 * beat at its bar's start plus its own start. A chord goes over the syllable
 * sounding when it starts, as a player writes it over a held word; a chord in
 * a rest goes over the next syllable, and one more than a bar before the next
 * line is instrumental and goes on a chord-only line.
 */
import type { model } from "@coderline/alphatab"
import type { MusicalKey } from "./key.ts"
import { keyOfChords } from "./lyrics.ts"
import { noteInKey } from "./numeral.ts"
import { TICKS_PER_QUARTER } from "./score-bars.ts"
import { beatTicks, inferChords } from "./score-chords.ts"
import { playScore } from "./score-play.ts"
import { spell, unchanged } from "./spelling.ts"

export type ScoreChart = {
  /** Chords over lyrics, in the form `importPasted` reads. */
  readonly text: string
  /** The key the chords suggest, which the chart is written in. */
  readonly key: MusicalKey | null
  /** True when the chords were worked out from the notes, not named by the file's author. */
  readonly inferred: boolean
  /** True when the score has lyrics; without them the chart is chord-only lines. */
  readonly sung: boolean
}

/**
 * The score as chords over lyrics, or null when it has neither. The chords are
 * the ones the author named when they cover at least half the bars played;
 * otherwise they are worked out from the notes (`inferChords`) and spelled in
 * the key they suggest.
 */
export function chartFromScore(score: model.Score): ScoreChart | null {
  const played = playedBars(score)
  const named = namedChords(score, played)
  const inferred = new Set(named.map((c) => playedIndexAt(played, c.at))).size < played.length / 2
  const { chords, key } = inferred ? spelledInKey(inferChords(score, played)) : { chords: named, key: keyOf(named) }
  const syllables = sungSyllables(score, lyricTrack(score), played)
  if (chords.length === 0 && syllables.length === 0) return null
  return { text: layout(played, chords, breakLines(syllables)), key, inferred, sung: syllables.length > 0 }
}

type Played = { readonly bar: model.MasterBar; readonly at: number; readonly pass: number }
type ChordAt = { readonly at: number; readonly name: string }
type Syllable = { readonly at: number; readonly end: number; readonly text: string; readonly section: boolean }

/** The longest lyric line that fits a phone held upright. */
const MAX_LINE = 48
/** Chord-only lines hold four bars, each at least `BAR_WIDTH` columns wide. */
const BARS_PER_LINE = 4
const BAR_WIDTH = 8

/**
 * The chart text: section headers, chords over each lyric line, and chord-only
 * lines for the chords no syllable takes. A chord is written only where it
 * differs from the one sounding, and again after a section header. A chord-only
 * line marks every bar with "|", so a bar with no chord written in it still
 * counts: the chord before it goes on. A bar with a chord off its first beat is
 * written out beat by beat, "/" for a beat where no chord starts.
 */
function layout(
  played: ReadonlyArray<Played>,
  chords: ReadonlyArray<ChordAt>,
  lines: ReadonlyArray<ReadonlyArray<Syllable>>,
): string {
  const out: Array<string> = []
  let ci = 0
  let lastChord: string | null = null
  // The last chord written, which a section header does not end.
  let sounding: string | null = null
  // True from a section header until a chord-only run or a lyric line follows it.
  let opening = false
  const sections = played
    .filter((p) => p.bar.section?.text.trim())
    .map((p) => ({ at: p.at, label: p.bar.section!.text.trim() }))
  let si = 0
  const sectionsBefore = (t: number) => {
    for (; si < sections.length && sections[si]!.at <= t; si++) {
      chordLinesBefore(sections[si]!.at)
      out.push(`[${sections[si]!.label}]`)
      lastChord = null
      opening = true
    }
  }
  /** Whether `name` is to be written here; it is then the one sounding. */
  const changes = (name: string): boolean => {
    if (lastChord !== null && unchanged(lastChord, name)) return false
    lastChord = sounding = name
    return true
  }
  // Chords before `t` that no syllable takes, `BARS_PER_LINE` bars to a line. A chord still
  // held after the last of them is drawn for every bar up to `end`, an index in `played`.
  const chordLinesBefore = (t: number, end = played.filter((p) => p.at < t).length) => {
    // The chords written in each bar of the row, `at` in ticks from the bar line.
    let row: Array<Array<{ name: string; at: number }>> = []
    let rowStart = -1
    const close = () => {
      if (row.length === 0) return
      out.push(barRow(row.map((chords, k) => barCell(played[rowStart + k]!.bar, chords))))
      rowStart += row.length
      row = []
    }
    /** Draws the bars before `until`, full rows going out as they fill. */
    const drawTo = (until: number) => {
      while (rowStart + row.length < until) {
        if (row.length === BARS_PER_LINE) close()
        row.push([])
      }
    }
    // A run that opens a section restates the chord held into it, from the section's first bar,
    // unless that bar starts on another chord or goes to the line after the run.
    if (opening && sounding !== null) {
      const held = sounding
      const first = played.findIndex((p) => p.at >= sections[si - 1]!.at)
      const change = chords.slice(ci).find((c) => !unchanged(held, c.name))
      const bar = change ? playedIndexAt(played, change.at) : Infinity
      if (first < end && (bar > first || (bar === first && change!.at > played[first]!.at && change!.at < t))) {
        rowStart = first
        row = [changes(held) ? [{ name: held, at: 0 }] : []]
      }
    }
    opening = false
    for (; ci < chords.length && chords[ci]!.at < t; ci++) {
      const c = chords[ci]!
      const bar = playedIndexAt(played, c.at)
      if (rowStart < 0) rowStart = bar
      drawTo(bar + 1)
      if (changes(c.name)) row.at(-1)!.push({ name: c.name, at: c.at - played[bar]!.at })
    }
    if (rowStart < 0) return
    // Repeats of the held chord between `t` and `end`, the bar where a lyric line starts, write
    // nothing and their bars are part of this run. The bar of the next change belongs to the line.
    while (
      ci < chords.length &&
      playedIndexAt(played, chords[ci]!.at) < end &&
      lastChord !== null &&
      unchanged(lastChord, chords[ci]!.name)
    )
      ci++
    const next = chords[ci]
    drawTo(next ? Math.min(end, playedIndexAt(played, next.at)) : end)
    close()
  }
  for (const [li, line] of lines.entries()) {
    const start = line[0]!.at
    sectionsBefore(start)
    chordLinesBefore(start - barLength(played, start), playedIndexAt(played, start))
    let lyric = ""
    const placed: Array<{ chord: string; column: number; at: number }> = []
    const take = (until: number, column: number) => {
      for (; ci < chords.length && chords[ci]!.at < until; ci++) {
        const c = chords[ci]!
        if (changes(c.name)) placed.push({ chord: c.name, column, at: c.at })
      }
    }
    for (const [k, s] of line.entries()) {
      take(s.end, lyric.length)
      lyric += sung(s, k === line.length - 1)
    }
    // Line end: a chord in the rest after the last word, within a bar, is written over that word,
    // unless it starts within a beat of the next line, where it leads that line.
    const last = line.at(-1)!
    const nextStart = lines[li + 1]?.[0]?.at ?? Infinity
    take(
      Math.min(last.end + barLength(played, last.end), nextStart - TICKS_PER_QUARTER),
      lyric.length - sung(last, true).length,
    )
    // Line start: a line's first chord, when it comes within the line's first bar, is written over
    // its first word, so a pickup word sung before the bar line still begins under its chord.
    const first = placed[0]
    if (first && first.column > 0 && first.at < start + barLength(played, start)) first.column = 0
    if (placed.length > 0) out.push(chordRow(placed))
    opening = false
    out.push(lyric.trimEnd())
  }
  sectionsBefore(Infinity)
  chordLinesBefore(Infinity)
  return out.join("\n")
}

/**
 * The master bars in playing order, as alphaTab plays them: repeats, alternate
 * endings and jump directions included. `pass` is the 0-based repeat pass that
 * selects a bar's stacked lyric line.
 */
export function playedBars(score: model.Score): Array<Played> {
  const inherited = inheritedEndings(score)
  const heard = new Map<number, number>()
  return playScore(score).masterBars.map(({ masterBar: bar, start }) => {
    const count = heard.get(bar.index) ?? 0
    heard.set(bar.index, count + 1)
    const endings = bar.alternateEndings || inherited.get(bar.index) || 0
    const passes = endingPasses(endings)
    const pass = passes.length === 0 ? count : passes[Math.min(count, passes.length - 1)]!
    return { bar, at: start, pass }
  })
}

/** The alternate ending each bar inherits from the last ended bar before it in its repeat group. */
function inheritedEndings(score: model.Score): Map<number, number> {
  const out = new Map<number, number>()
  const seen = new Set<model.MasterBar>()
  for (const bar of score.masterBars) {
    const group = bar.repeatGroup
    const opening = group?.opening
    if (!group?.isClosed || opening === null || opening === undefined || seen.has(opening)) continue
    seen.add(opening)
    const last = Math.max(...group.closings.map((closing) => closing.index))
    let endings = 0
    for (const member of group.masterBars) {
      if (member.index > last) break
      if (member.alternateEndings !== 0) endings = member.alternateEndings
      out.set(member.index, endings)
    }
  }
  return out
}

/** The repeat passes a bar with `endings` is played on, from its ending bits. */
function endingPasses(endings: number): Array<number> {
  const passes: Array<number> = []
  for (let pass = 0; pass < 31; pass++) if ((endings & (1 << pass)) !== 0) passes.push(pass)
  return passes
}

/** The chords the author named, on any track, in playing order; the first one wins a shared tick. */
export function namedChords(score: model.Score, played: ReadonlyArray<Played>): Array<ChordAt> {
  const events = new Map<number, string>()
  for (const p of played) {
    for (const beat of beatsOf(score, p.bar.index)) {
      const name = beat.chord?.name.trim()
      const at = p.at + beat.playbackStart
      if (name && !events.has(at)) events.set(at, name)
    }
  }
  return [...events.entries()].sort((a, b) => a[0] - b[0]).map(([at, name]) => ({ at, name }))
}

/** Heard chords named in the key they suggest: Db in Ab, not C#. */
function spelledInKey(heard: ReturnType<typeof inferChords>): { chords: Array<ChordAt>; key: MusicalKey | null } {
  const key = keyOfChords(heard.map((c) => ({ root: c.root, minor: c.quality === "m" })))
  return { chords: heard.map((c) => ({ at: c.at, name: noteInKey(c.root, key ?? "C") + c.quality })), key }
}

function keyOf(chords: ReadonlyArray<ChordAt>): MusicalKey | null {
  return keyOfChords(
    chords.flatMap((c) => {
      const s = spell(c.name)
      return s ? [{ root: s.root, minor: s.tones.get(3) === 3 }] : []
    }),
  )
}

/** The track with the most beats that carry a syllable, or -1 when none does. */
function lyricTrack(score: model.Score): number {
  let best = -1
  let most = 0
  for (const track of score.tracks) {
    const n = track.staves
      .flatMap((s) => s.bars.flatMap((b) => b.voices.flatMap((v) => v.beats)))
      .filter((b) => b.lyrics?.some(Boolean)).length
    if (n > most) {
      most = n
      best = track.index
    }
  }
  return best
}

/**
 * The sung syllables in playing order. On pass p through a repeat a bar sings
 * lyric line p when it has one, else line 0: authors stack verse 2 under verse 1.
 * A syllable sounds until the next rest or the next syllable, so a note tied
 * over or a melisma without a lyric of its own still belongs to it.
 */
function sungSyllables(score: model.Score, track: number, played: ReadonlyArray<Played>): Array<Syllable> {
  const syllables: Array<Syllable> = []
  if (track < 0) return syllables
  const staff = score.tracks[track]!.staves[0]!
  let open: Omit<Syllable, "end"> | null = null
  const close = (at: number) => {
    if (open) syllables.push({ ...open, end: at })
    open = null
  }
  for (const p of played) {
    const beats = staff.bars[p.bar.index]?.voices[0]?.beats ?? []
    const line = beats.some((b) => b.lyrics?.[p.pass]) ? p.pass : 0
    let first = true
    for (const beat of beats) {
      const at = p.at + beat.playbackStart
      const text = beat.lyrics?.[line]?.trim()
      if (beat.isRest || text) close(at)
      if (!text) continue
      open = { at, text, section: first && !!p.bar.section?.text.trim() }
      first = false
    }
  }
  const end = played.at(-1)
  close(end ? end.at + end.bar.calculateDuration() : 0)
  return syllables
}

/**
 * Lines end at a section. alphaTab drops the line ends of the author's lyric
 * text, so a line longer than `MAX_LINE` is split at its longest rest, until
 * each part fits.
 */
function breakLines(syllables: ReadonlyArray<Syllable>): Array<ReadonlyArray<Syllable>> {
  const lines: Array<Array<Syllable>> = []
  for (const [i, s] of syllables.entries()) {
    const prev = syllables[i - 1]
    if (!prev || (s.section && !prev.text.endsWith("-"))) lines.push([])
    lines.at(-1)!.push(s)
  }
  return lines.flatMap(fit)
}

function fit(line: ReadonlyArray<Syllable>): Array<ReadonlyArray<Syllable>> {
  if (line.map((s, k) => sung(s, k === line.length - 1)).join("").length <= MAX_LINE) return [line]
  const gap = (k: number) => line[k]!.at - line[k - 1]!.end
  let best = -1
  for (let k = 1; k < line.length; k++) {
    if (line[k - 1]!.text.endsWith("-")) continue
    // On equal rests, the split nearer the middle leaves two lines of even length.
    if (
      best < 0 ||
      gap(k) > gap(best) ||
      (gap(k) === gap(best) && Math.abs(k - line.length / 2) < Math.abs(best - line.length / 2))
    )
      best = k
  }
  return best < 0 ? [line] : [...fit(line.slice(0, best)), ...fit(line.slice(best))]
}

/** A syllable as it is written in its line: one ending in "-" joins the next, any other is followed by a space. */
function sung(s: Syllable, last: boolean): string {
  return s.text.endsWith("-") ? s.text.slice(0, -1) : last ? s.text : `${s.text} `
}

function beatsOf(score: model.Score, barIndex: number): Array<model.Beat> {
  return score.tracks.flatMap((t) => t.staves.flatMap((s) => s.bars[barIndex]?.voices.flatMap((v) => v.beats) ?? []))
}

/** The index in `played` of the bar sounding at tick `at`. */
function playedIndexAt(played: ReadonlyArray<Played>, at: number): number {
  return Math.max(
    0,
    played.findLastIndex((p) => p.at <= at),
  )
}

function barLength(played: ReadonlyArray<Played>, at: number): number {
  return played[playedIndexAt(played, at)]?.bar.calculateDuration() ?? 4 * TICKS_PER_QUARTER
}

/** A bar of a chord-only line: its chord, or its beats when a chord is off the first one. */
function barCell(bar: model.MasterBar, chords: ReadonlyArray<{ name: string; at: number }>): string {
  const beat = beatTicks(bar)
  if (chords.length === 0) return ""
  if (chords.length === 1 && chords[0]!.at < beat) return chords[0]!.name
  return Array.from({ length: Math.ceil(bar.calculateDuration() / beat) }, (_, i) => {
    const here = chords.filter((c) => Math.floor(c.at / beat) === i)
    return here.length === 0 ? "/" : here.map((c) => c.name).join(" ")
  }).join(" ")
}

/** Bars between "|", padded so that short ones line up from row to row. */
function barRow(cells: ReadonlyArray<string>): string {
  return `${cells.map((cell) => `| ${cell.padEnd(BAR_WIDTH - 3)} `).join("")}|`
}

function chordRow(chords: ReadonlyArray<{ chord: string; column: number }>): string {
  let row = ""
  for (const { chord, column } of chords)
    row = row.padEnd(row === "" ? column : Math.max(column, row.length + 1)) + chord
  return row
}
