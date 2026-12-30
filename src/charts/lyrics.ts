/**
 * Lyrics charts: chords placed over words.
 *
 * A lyrics chart is stored as ChordPro text (docs/adr/0002). Players paste
 * chords over lyrics; `importPasted` turns that into the stored text, and
 * `exportChords` turns it back. Directives and alphaTex pass through both as
 * written, so a power user can write them. `renderLyrics` turns stored text into plain data
 * a view can draw, transposed to the key the player needs.
 *
 * Pure and free of the DOM, so the server and the browser share it.
 */
import { isBarMark } from "./bar-mark.ts"
import { Chord, ChordLyricsPair, ChordProParser, Key, Literal, Tag } from "chordsheetjs"
import type { MusicalKey } from "./key.ts"
import { anchorLine, enclosingSection, inPhrase, parseDoc } from "./doc.ts"
import { readScoreLink, type ScoreLinkReading } from "./score-link.ts"
import { findSlashBass, readNote, spell, spellNote } from "./spelling.ts"

/**
 * One drawable piece of a chart line. `start` and `end` are its range in the
 * anchor text of the stored chart (see doc.ts), which marks anchor to; they do
 * not change when the chart is shown in another key.
 */
export type ChartItem = { readonly start: number; readonly end: number } & (
  | { kind: "pair"; chord: string; lyric: string }
  /** `writtenIn` is set on a tab section drawn in another key: its tab is shown as written, in that key. */
  | { kind: "section"; label: string; writtenIn?: string }
  | { kind: "comment"; text: string }
  /** A line of ASCII tab, kept exactly as written: its columns are the music. */
  | { kind: "tab"; text: string }
  /**
   * A phrase: `tex` is its alphaTex (docs/adr/0003). Its range covers its
   * name and every line of its notation. `writtenIn` is set when the chart is
   * drawn in another key, since the notation is drawn as written.
   */
  | { kind: "phrase"; name: string; tex: string; writtenIn?: string }
  /** A score link (docs/adr/0004): the bars of a score chart, drawn in place. */
  | { kind: "score"; reading: ScoreLinkReading }
)

/**
 * A drawn chart line; an empty one is a blank line. A directive that draws
 * nothing (`{key}`, a section's end) gives no line, and a phrase's lines give
 * one line holding the phrase.
 */
export type ChartLine = ReadonlyArray<ChartItem>

/**
 * The stored chart, drawn in `shownKey`.
 *
 * ChordSheetJS moves every chord by the interval between the written key and
 * the shown key and keeps each chord's quality, so a shown key in the other
 * mode gives the same chords moved by that interval. A chart with no written
 * key, or one that names no pitch (`do`, `H2`, `1`), cannot move and is
 * returned as written.
 *
 * ChordSheetJS moves only the names it parses, and it parses neither `6/9`,
 * slash tones such as `(b9/b13)` nor a group's bracket. So it is given each
 * name's stem, and the rest is put back as written (`splitName`). It also gives
 * a natural note the shown key's accidental, which `plainNatural` undoes, and
 * transposes the lines of tab and grid sections, which are drawn as written,
 * so it is given those empty.
 */
export function renderLyrics(source: string, shownKey?: string | null): ReadonlyArray<ChartLine> {
  const stored = new ChordProParser().parse(source)
  const names = new Map<ChordLyricsPair, ReturnType<typeof splitName>>()
  const song =
    stored.key && shownKey && shownKey !== stored.key && hasPitch(stored.key)
      ? stored
          .mapItems((item) => {
            if (item instanceof Literal) return new Literal("")
            if (!(item instanceof ChordLyricsPair)) return item
            const name = splitName(item.chords)
            names.set(item, name)
            return item.set({ chords: name.stem })
          })
          .changeKey(shownKey)
      : stored
  const writtenIn = song === stored ? {} : { writtenIn: stored.key! }
  const lines: Array<ChartLine> = []
  // The phrase whose lines are being read, from its start line to its end line.
  let phrase: { name: string; tex: Array<string>; start: number; end: number } | null = null
  const closePhrase = () => {
    if (!phrase) return
    lines.push([
      {
        kind: "phrase",
        name: phrase.name,
        tex: phrase.tex.join("\n"),
        start: phrase.start,
        end: phrase.end,
        ...writtenIn,
      },
    ])
    phrase = null
  }
  let offset = 0
  song.lines.forEach((line, lineIndex) => {
    if (lineIndex > 0) offset += 1
    const items = line.items.flatMap((item, itemIndex): ReadonlyArray<ChartItem> => {
      // Ranges come from the stored chart: a transposed chord may be longer or shorter.
      const start = offset
      const written = stored.lines[lineIndex]!.items[itemIndex]
      offset += anchorSegment(written).length
      if (item instanceof Tag && isPhraseStart(item.name)) {
        phrase = { name: item.label || item.value, tex: [], start, end: offset }
        return []
      }
      if (phrase && written instanceof Literal) {
        phrase.tex.push(written.string)
        phrase.end = offset
        return []
      }
      if (item instanceof Tag && item.isSectionEnd()) closePhrase()
      // ChordSheetJS transposes chord names in a tab line too; tab is shown as written, chords and frets alike.
      let drawn = item instanceof Literal ? written : item
      if (song !== stored && item instanceof ChordLyricsPair && written instanceof ChordLyricsPair) {
        const name = names.get(written)!
        drawn = item.set({ chords: name.restore(plainNatural(item.chords, name.stem, shownKey!)) })
      }
      const shown = toItem(drawn, start, offset)
      return item instanceof Tag && isTabStart(item.name) ? shown.map((i) => ({ ...i, ...writtenIn })) : shown
    })
    if (items.length > 0 || (line.items.length === 0 && !phrase)) lines.push(items)
  })
  closePhrase()
  return lines
}

/**
 * True when ChordSheetJS can move a chart from `key`. It parses no key in some
 * text (`H2`), and in other text a key with no pitch (`do`, `1`, `IV`), and
 * throws on changing from either.
 */
function hasPitch(key: string): boolean {
  return typeof Key.parse(key)?.grade === "number"
}

/**
 * A moved chord whose root `spellNote` gives a plain name (Fb, Cb, E#, B#),
 * named plainly unless the shown key holds that note: the IV of Gb is Cb, and
 * a minor key also holds its raised 7th, the B# of C#m. The slash bass is
 * spelled from the new root by its interval in the `written` chord, which the
 * moved name may have lost (B#/E for B/D#).
 */
function plainNatural(moved: string, written: string, shownKey: string): string {
  const chord = Chord.parse(moved)
  // A slash bass written alone has no root.
  const note = chord?.root ?? chord?.bass
  if (!chord || !note) return moved
  const name = note.toString({ showMinor: false })
  // A solfège name (Si, Fab) is no letter note, and is left as it is.
  const read = readNote(name, 0)
  if (read?.end !== name.length) return moved
  const plain = spellNote(read.pitchClass, 0, name)
  if (plain === name || note.isDiatonicInContext(Key.parse(shownKey)!) || isRaisedSeventh(name, shownKey)) return moved
  const natural = Key.parse(plain)!
  if (!chord.root) return chord.set({ bass: natural }).toString()
  const from = Chord.parse(written)!
  const bass = from.bass ? chord.bass!.respellForTransposition(from.bass, from.root!, natural) : null
  return chord.set({ root: natural, bass }).toString()
}

/** True for the 7th of a minor key raised a semitone, on the letter below the tonic's. */
function isRaisedSeventh(name: string, key: string): boolean {
  const letters = "CDEFGAB"
  return (
    key.endsWith("m") &&
    name[0] === letters[(letters.indexOf(key[0]!) + 6) % 7] &&
    readNote(name, 0)!.pitchClass === (readNote(key, 0)!.pitchClass + 11) % 12
  )
}

/** The distinct chord names of a rendered chart, in the order each first appears. */
export function chartChords(lines: ReadonlyArray<ChartLine>): ReadonlyArray<string> {
  const seen = new Set<string>()
  const result: Array<string> = []
  for (const line of lines) {
    for (const item of line) {
      if (item.kind !== "pair") continue
      const chord = item.chord.trim()
      if (chord === "" || isBarMark(chord)) continue
      if (seen.has(chord)) continue
      seen.add(chord)
      result.push(chord)
    }
  }
  return result
}

/** The text one item contributes to the anchor text. */
function anchorSegment(item: unknown): string {
  if (item instanceof ChordLyricsPair) {
    const chords = item.chords.trim()
    return (chords ? `[${chords}]` : "") + (item.lyrics ?? "")
  }
  if (item instanceof Tag) {
    if (item.isSectionStart()) return item.label || item.value
    if (item.isComment()) return item.value
  }
  if (item instanceof Literal) return item.string
  return ""
}

/**
 * Chords a player is likely to drop in a chart written in `key`: the chords
 * built on its scale, spelled the way that key spells them. They come from a
 * template written in C (or A minor) and moved with the same transposition the
 * chart uses, so the spelling rules live in one place.
 */
export function suggestedChords(key: string): ReadonlyArray<string> {
  const minor = key.endsWith("m")
  const template = minor ? "{key: Am}\n[Am]a[C]a[Dm]a[E]a[E7]a[F]a[G]a" : "{key: C}\n[C]a[Dm]a[Em]a[F]a[G]a[G7]a[Am]a"
  return renderLyrics(template, key)
    .flat()
    .flatMap((item) => (item.kind === "pair" && item.chord ? [item.chord] : []))
}

/**
 * Whether `name` can be written between `[` and `]` in a chart as one chord:
 * no brackets, whitespace or control characters, which would change the line
 * around it, and a name ChordSheetJS or `isChordToken` reads as a chord.
 */
export function isChordName(name: string): boolean {
  if (name === "" || /[[\]\s\p{Cc}]/u.test(name)) return false
  let depth = 0
  for (const character of name) {
    if (character === "(") depth += 1
    if (character === ")" && --depth < 0) return false
  }
  if (depth !== 0) return false
  if (NO_CHORD.test(name) || Chord.parse(name) !== null) return true
  // A group's bracket and a chart symbol are chord-line tokens, not chords.
  return bareName(name) === name && !CHART_SYMBOL.test(name) && isChordToken(name)
}

/** No chord on this beat. ChordSheetJS does not parse it, so the chart reader and the sheet accept it by spelling. */
const NO_CHORD = /^N\.?C\.?$/
function toItem(item: unknown, start: number, end: number): ReadonlyArray<ChartItem> {
  if (item instanceof ChordLyricsPair) {
    const chord = item.chords.trim()
    const lyric = item.lyrics ?? ""
    return chord || lyric ? [{ kind: "pair", chord, lyric, start, end }] : []
  }
  if (item instanceof Tag && item.isSectionStart())
    return [{ kind: "section", label: item.label || item.value, start, end }]
  if (item instanceof Tag && item.isComment()) return [{ kind: "comment", text: item.value, start, end }]
  // ChordSheetJS keeps each line of a tab section as one literal, unparsed.
  if (item instanceof Literal) return [{ kind: "tab", text: item.string, start, end }]
  if (item instanceof Tag && item.name === "score")
    return [{ kind: "score", reading: readScoreLink(item.value), start, end }]
  return []
}

/** `{start_of_tab}` and its short form `{sot}`. */
export function isTabStart(directiveName: string): boolean {
  return directiveName === "start_of_tab" || directiveName === "sot"
}

/** The end of a phrase's textblock. */
function isPhraseEnd(directiveName: string): boolean {
  return directiveName === "end_of_textblock"
}

/**
 * A phrase is stored as a ChordPro textblock (docs/adr/0003): the only section
 * whose lines ChordSheetJS neither parses nor transposes, which alphaTex needs.
 */
export function isPhraseStart(directiveName: string): boolean {
  return directiveName === "start_of_textblock"
}

/** The start of a section whose lines ChordSheetJS keeps as written: tab or a phrase. */
export function isLiteralStart(directiveName: string): boolean {
  return isTabStart(directiveName) || isPhraseStart(directiveName)
}

/** The end of a section whose lines ChordSheetJS keeps as written. */
export function isLiteralEnd(directiveName: string): boolean {
  return ["end_of_tab", "eot", "end_of_textblock"].includes(directiveName)
}

/**
 * Turns pasted chords-over-lyrics text into the stored chart text (ChordPro).
 * Each chord goes into the lyric line under it at the column it was typed at.
 * The lyrics are kept exactly, except for what the chart parser reads as syntax:
 * `[ ] { }` become parentheses, `#` (a comment to the end of the line) becomes
 * `♯`, and a backslash (an escape) becomes `∖`. Header lines (`[Chorus]`,
 * `Verse 1:`) start sections.
 *
 * A run of ASCII tab lines becomes a tab section, kept exactly, with a chord
 * row typed just above a tab line kept in it so the chords stay over their
 * notes. Sections do not nest, so a tab run ends the section it is in; when
 * nothing came between a header and the tab, the tab section takes the
 * header's label.
 *
 * A line of directives that the form writes no other way is kept exactly as
 * written: a comment, a phrase's textblock (docs/adr/0003) and any other
 * directive outside the form's own grammar. Sections are written as `[Header]`
 * lines and the key comes from `writtenKey`, so `{start_of_verse}`, `{key}`
 * and friends are read as words, like any other line the form does not know.
 * Inside a phrase every line is kept, since alphaTex may hold anything.
 *
 * ChordSheetJS's own chords-over-words parsers are not used: on real pastes its
 * Ultimate Guitar parser drops spaces from lyrics, and neither parser turns
 * `[Verse 1]` into a section.
 *
 * Round trip: importPasted(exportChords(source, key), key) is byte-equal for
 * every chart importPasted makes, but one: words that are one chord name in
 * brackets that do not match (`[A}`) are stored as `(A)`, exported as `[A]`
 * and read back as section A. For a chart the drag editor wrote, the
 * labelled sections keep the same anchor text and the drawn chart is the same.
 */
export function importPasted(text: string, writtenKey?: string | null): string {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n")
  const out: Array<string> = writtenKey ? [`{key: ${writtenKey}}`] : []
  let open: string | null = null
  // Inside a phrase, whose lines are kept as written from `{start_of_textblock}` to its end.
  let phrase = false
  const close = () => {
    if (open) out.push(`{end_of_${open}}`)
    open = null
  }
  const startsTab = (i: number) => {
    const line = lines[i] ?? ""
    return isTabLine(line) || (isChordLine(line) && isTabLine(lines[i + 1] ?? ""))
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trimEnd()
    if (phrase) {
      out.push(line)
      if (directiveLine(line)?.some((tag) => isPhraseEnd(tag.name))) phrase = false
      continue
    }
    const kept = keptDirectives(line)
    if (kept) {
      // A kept section start closes any section opened from a [Header] above it, so sections never nest.
      if (kept.some((tag) => tag.isSectionStart())) close()
      out.push(line)
      phrase = kept.some((tag) => isPhraseStart(tag.name))
      continue
    }
    if (startsTab(i)) {
      const header = open ? /^\{start_of_\w+: (.*)\}$/.exec(out[out.length - 1]!) : null
      if (header) {
        out.pop()
        open = null
      } else close()
      out.push(header ? `{start_of_tab: ${header[1]}}` : "{start_of_tab}")
      for (; i < lines.length && startsTab(i); i++) out.push(lines[i]!.trimEnd())
      i--
      out.push("{end_of_tab}")
      continue
    }
    const header = sectionHeader(line)
    if (header) {
      close()
      open = /chorus/i.test(header) && !/pre/i.test(header) ? "chorus" : "verse"
      out.push(`{start_of_${open}: ${header}}`)
      continue
    }
    if (!isChordLine(line)) {
      out.push(escapeLyrics(line))
      continue
    }
    const next = lines[i + 1]?.trimEnd() ?? ""
    // A line kept as a directive does not belong under the chords above it.
    if (next.trim() !== "" && !isChordLine(next) && !sectionHeader(next) && !keptDirectives(next)) {
      out.push(placeChords(next, chordColumns(line)))
      i++
    } else out.push(chordLineSource(line))
  }
  close()
  return out.join("\n")
}

/**
 * The stored chart as chords over lyrics, drawn in `shownKey`: the form
 * `importPasted` reads, so a chart can be copied out and pasted back in.
 *
 * Each chord sits on the row above the word it belongs to. A chord that would
 * touch the one before it moves right to leave a space, and a chord-only line
 * is followed by a blank line so the importer does not pair it with the lyrics
 * or tab below. Tab lines are written as stored, and a section with no label
 * gets no header line.
 *
 * A phrase and every other directive the form keeps are written as the stored
 * lines themselves, so they come back unchanged; a section is written as a
 * `[Header]` line, which the importer turns back into the section it came from.
 * The chart's key is not written: the form carries it as the key the player
 * chose, which is the argument `importPasted` takes.
 *
 * Round trip: importPasted(exportChords(source, key), key) is byte-equal for
 * every chart importPasted makes, with the one exception named there. For a
 * chart the drag editor wrote, the
 * labelled sections keep the same anchor text and the drawn chart is the same.
 */
export function exportChords(source: string, shownKey?: string | null): string {
  const out: Array<string> = []
  // True right after a chord-only row, which the importer would pair with a lyric row below it.
  let chordsOnly = false
  const drawn = renderLyrics(source, shownKey).flat()
  // Stored lines are read through parseDoc, the same line-indexed view doc.ts uses.
  const doc = parseDoc(source)
  const raw = source.split("\n")
  let next = 0 // the next drawn item, which items are in anchor order
  let at = 0 // where the current line's own text starts in the anchor text
  doc.forEach((line, index) => {
    if (index > 0) at += 1
    const lineAnchor = anchorLine(line)
    const end = at + lineAnchor.length
    // The items drawn for this line: every drawn item starting within it. A
    // phrase's or a comment's line is written as stored below, not from its item.
    const items: Array<Exclude<ChartItem, { kind: "phrase" | "comment" }>> = []
    while (next < drawn.length && drawn[next]!.start <= end) {
      const item = drawn[next++]!
      if (item.kind !== "phrase" && item.kind !== "comment") items.push(item)
    }
    at = end
    const rawLine = raw[index]!
    // The same reading of a line as the importer's, so what one keeps the other keeps.
    const tags = directiveLine(rawLine)

    // Inside a phrase every line is written as stored, verbatim (one phrase rule shared with doc.ts).
    if (inPhrase(doc, index)) {
      out.push(rawLine)
      chordsOnly = false
      return
    }
    // An unlabelled (non-tab) section is shown as its stored directive lines, not as a [Header].
    if (tags?.every((tag) => tag.isSectionStart() && !isTabStart(tag.name) && !(tag.label || tag.value))) {
      out.push(rawLine)
      chordsOnly = false
      return
    }
    // A phrase start line is written as stored.
    if (tags?.every((tag) => isPhraseStart(tag.name))) {
      out.push(rawLine)
      chordsOnly = false
      return
    }
    // A section end line is kept only when it closes an unlabelled section.
    if (tags?.every((tag) => tag.isSectionEnd())) {
      const open = enclosingSection(doc, index)
      const raw =
        open !== null && open.kind !== "tab" ? (doc[open.start] as { kind: "directive"; raw: string }).raw : ""
      const label = /^\{\s*start_of_\w+\s*(?::\s*(.*?))?\s*\}$/.exec(raw)?.[1]
      const unlabelled = open !== null && open.kind !== "tab" && (label ?? "").trim() === ""
      if (unlabelled) {
        out.push(rawLine)
        chordsOnly = false
        return
      }
      // The importer writes section ends for labelled sections.
      return
    }
    // The importer writes the key from its argument; a key change later round-trips.
    if (tags?.every((tag) => tag.name === "key" && index === 0)) return
    // Every other directive line is kept as written.
    if (tags && tags.length > 0 && !tags.some((tag) => tag.isSectionStart() || tag.isSectionEnd())) {
      out.push(rawLine)
      chordsOnly = false
      return
    }

    let chords = ""
    let lyrics = ""
    for (const item of items) {
      if (item.kind === "section") {
        if (item.label) out.push(`[${item.label}]`)
      } else if (item.kind === "tab") {
        if (chordsOnly) out.push("")
        out.push(item.text)
      } else if (item.kind === "pair") {
        if (item.chord) {
          const gap = chords.length >= lyrics.length && chords !== "" ? " " : ""
          chords = chords.padEnd(lyrics.length, " ") + gap + item.chord
        }
        lyrics += item.lyric
      }
    }
    const text = lyrics.trimEnd()
    if (chords) out.push(chords)
    if (text) {
      if (chordsOnly && !chords) out.push("")
      // Words the importer would take for a chord row were typed in brackets, as `[A] (x2)` is,
      // which it kept as `(A) (x2)`: written in brackets again, they stay words. A
      // lone `(A)` is read back as section A: a chart that stored a section as words gets it back.
      out.push(isChordLine(text) ? text.replaceAll("(", "[").replaceAll(")", "]") : text)
    } else if (items.length === 0) out.push("")
    chordsOnly = chords !== "" && text === ""
  })
  return out.join("\n")
}

const isTag = (item: unknown): item is Tag => item instanceof Tag

/**
 * The directives of one pasted line, or null when the chart parser does not
 * read the line as directives alone: not a `{...}` line, not parseable, or
 * words beside a directive.
 */
function directiveLine(line: string): ReadonlyArray<Tag> | null {
  if (!/^\{.*\}$/.test(line)) return null
  let items: ReadonlyArray<unknown>
  try {
    items = new ChordProParser().parse(line).lines.flatMap((parsed) => parsed.items)
  } catch {
    return null
  }
  return items.length > 0 && items.every(isTag) ? items : null
}

/**
 * A directive the paste form carries as written: not a section, which the form
 * writes as a `[Header]` line, and not the key, which the form carries as the
 * key the player chose. A phrase has no other form, so it is kept.
 */
/** The directives of a line the form keeps as written, or null when it keeps no such line. */
function keptDirectives(line: string): ReadonlyArray<Tag> | null {
  const tags = directiveLine(line)
  return tags && tags.length > 0 ? tags : null
}

/**
 * A chord-only line (an intro, a turnaround, a solo's changes) as ChordPro:
 * each chord at its column over blank text, so the line keeps the spacing it
 * was written with. `line` must pass `isChordLine`.
 */
export function chordLineSource(line: string): string {
  const trimmed = line.trimEnd()
  return placeChords(" ".repeat(trimmed.length), chordColumns(trimmed)).trimEnd()
}

/**
 * Pasted text as lines to put inside a chart that already exists: what
 * `importPasted` makes of it, without the song's details (key, title, artist,
 * tempo and the like), which belong to the chart and not to a passage of it.
 */
export function pastedPassage(text: string): string {
  return importPasted(text)
    .split("\n")
    .filter((line) => !directiveLine(line)?.every((tag) => tag.isMetaTag()))
    .join("\n")
}

function chordColumns(line: string): ReadonlyArray<{ column: number; chord: string }> {
  return [...line.matchAll(/\S+/g)].map((m) => ({ column: m.index, chord: m[0] }))
}

function placeChords(lyrics: string, chords: ReadonlyArray<{ column: number; chord: string }>): string {
  let result = ""
  let at = 0
  for (const { column, chord } of chords) {
    const offset = Math.min(column, lyrics.length)
    result += escapeLyrics(lyrics.slice(at, offset)) + `[${chord}]`
    at = offset
  }
  return result + escapeLyrics(lyrics.slice(at))
}

/**
 * The label of a header line, or null. A line that is one bracketed label is a
 * header even when the label names a chord, since a section may be called `A`
 * or `B1`: chords over words are not bracketed. A repeat or other chart symbol
 * in brackets (`[x2]`) is not one. Without brackets, `A:` stays words.
 */
function sectionHeader(line: string): string | null {
  const bracketed = /^\s*\[([^\]]+)\]\s*$/.exec(line)?.[1]!.trim()
  if (bracketed !== undefined) return bracketed.split(/\s+/).every((t) => CHART_SYMBOL.test(t)) ? null : bracketed
  const named = /^\s*([A-Za-z][A-Za-z -]*\d*)\s*:\s*$/.exec(line)?.[1]
  return named !== undefined && !isChordLine(named) ? named.trim() : null
}

/**
 * True for a line of ASCII tab (`e|--0--3h5--|`): an optional string name,
 * then dashes, frets, bar lines and technique letters, with at least four
 * dashes making up a third of it, and a bar line or a string name.
 */
export function isTabLine(line: string): boolean {
  const trimmed = line.trim()
  const body = trimmed.replace(/^[A-Ga-g][#b]?(?=\s*[|:-])/, "")
  const dashes = body.match(/-/g)?.length ?? 0
  return (
    dashes >= 4 &&
    dashes * 3 >= body.length &&
    (body.includes("|") || body !== trimmed) &&
    /^[\s|:\-0-9a-zA-Z/\\~()<>^.*=+]+$/.test(body)
  )
}

/** True when every token on the line is a chord or a chart symbol (bar lines, repeats, N.C.). */
export function isChordLine(line: string): boolean {
  const tokens = line.trim().split(/\s+/)
  return line.trim() !== "" && tokens.every(isChordToken)
}

/** What stands in the stored chart for each character the chart parser reads as syntax. */
const LYRIC_STAND_INS: Record<string, string> = { "[": "(", "]": ")", "{": "(", "}": ")", "#": "♯", "\\": "∖" }

function escapeLyrics(text: string): string {
  return text.replace(/[[\]{}#\\]/g, (c) => LYRIC_STAND_INS[c]!)
}

/** Bar lines, a held beat, a beat slash, N.C. and repeats (`x2`). */
const CHART_SYMBOL = /^(?:\|\|?|-|\/|N\.?C\.?|\(?x\d+\)?)$/

/**
 * A name in the plain form, with any numbers: also those that name no tone
 * `spell` knows (C7b6, C7add6). The first group is the root and its triad, which
 * `spell` always reads. Ami is a word before it is a chord.
 */
const PLAIN_NAME =
  /^(?!Ami$)([A-G][#b]?(?:m|mi|maj|min|dim|aug|M)?)(?:sus|add)?[0-9]*(?:sus[24]?|add[0-9]+|[#b][0-9]+)*(?:\/[A-G][#b]?)?$/

/** Lower-case letters alone, as words have (Emma, Go), or a trailing mark that no name ends in. */
const WORD = /^[A-G][a-z]*$|[,/]$/

/**
 * True for a chart symbol or a chord name. `spell` says what a chord name is,
 * but it also reads some words (Go is G diminished, Emma an E minor), so a word
 * counts only in the plain form. Its hyphens are left out first: `Do-o-o` is sung.
 */
function isChordToken(token: string): boolean {
  if (CHART_SYMBOL.test(token)) return true
  const name = bareName(token)
  if (PLAIN_NAME.test(name)) return true
  const letters = name.replaceAll("-", "")
  if (WORD.test(letters) && !PLAIN_NAME.test(letters)) return false
  return spell(name) !== null
}

/**
 * A chord token without the brackets around it or around the group it starts or
 * ends: `(G` and `C)` of `(G C)`. A bracket that closes one in the name stays: `F7M(9)`.
 */
function bareName(token: string): string {
  const name = token.replace(/^\(+/, "")
  let unopened = name.split(")").length - name.split("(").length
  let end = name.length
  while (unopened > 0 && name[end - 1] === ")") {
    unopened -= 1
    end -= 1
  }
  return name.slice(0, end)
}

/** A suffix that makes ChordSheetJS read a minor chord: `m7`, not `maj7`. It spells the bass by it. */
const MINOR_SUFFIX = /^m(?!a)/

/**
 * A written chord as two parts: `stem`, the root, minor mark and bass, which
 * ChordSheetJS can move, and `restore`, which puts the rest of the name and
 * any group bracket back around the moved stem. Text that is no chord name is
 * its own stem, or has an empty one and stays as written when ChordSheetJS
 * cannot move it.
 */
function splitName(written: string): { readonly stem: string; readonly restore: (moved: string) => string } {
  const token = written.trim()
  const name = bareName(token)
  const root = isChordToken(token) ? readNote(name, 0) : null
  if (root === null) {
    return canTranspose(token) ? { stem: written, restore: (moved) => moved } : { stem: "", restore: () => written }
  }
  const bass = findSlashBass(name, root.end)
  const suffix = name.slice(root.end, bass?.at)
  const rootName = name.slice(0, root.end)
  const bassName = bass === null ? "" : name.slice(bass.at + 1)
  // ChordSheetJS cannot reliably move notes with repeated accidentals. Use
  // their equivalent pitch with at most one accidental before transposing.
  const stemRoot = rootName.length > 2 ? spellNote(root.pitchClass, 0, rootName) : rootName
  const stemBass = bass === null ? "" : "/" + (bassName.length > 2 ? spellNote(bass.pitchClass, 0, bassName) : bassName)
  const open = token.length - token.replace(/^\(+/, "").length
  return {
    stem: stemRoot + (MINOR_SUFFIX.test(suffix) ? "m" : "") + stemBass,
    restore: (moved) => {
      const movedRoot = readNote(moved, 0)!
      const movedBass = findSlashBass(moved, movedRoot.end)
      return (
        token.slice(0, open) +
        moved.slice(0, movedRoot.end) +
        suffix +
        (movedBass === null ? "" : moved.slice(movedBass.at)) +
        token.slice(open + name.length)
      )
    },
  }
}

/**
 * False for a name ChordSheetJS reads as a chord and then throws on moving: it
 * reads solfege in any case but can only move it written `Do`, not `do` or `DO`.
 */
function canTranspose(name: string): boolean {
  try {
    Chord.parse(name)?.transpose(1)
    return true
  } catch {
    return false
  }
}

/**
 * True when a song has a chart of chords over lyrics. A score draws no chord
 * names, so the chord controls belong to a lyrics chart and to nothing else.
 * Every place that shows them asks here, so they appear and go together.
 */
export const hasLyricsChart = (list: ReadonlyArray<{ readonly kind: string }>): boolean =>
  list.some((chart) => chart.kind === "lyrics")

const NOTE_INDEX: Record<string, number> = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
}

/** The root and third of each chord written in `text`, from `[G]` brackets and chord lines. */
function collectChords(text: string): ReadonlyArray<{ readonly root: number; readonly minor: boolean }> {
  const tokens = [
    ...[...text.matchAll(/\[([^\]]+)\]/g)].map((match) => match[1]!.trim()),
    ...text
      .split("\n")
      .filter(isChordLine)
      .flatMap((line) => line.trim().split(/\s+/)),
  ]
  return tokens.filter(isChordToken).flatMap((token) => {
    const name = bareName(token)
    const chord = spell(PLAIN_NAME.exec(name)?.[1] ?? name)
    return chord ? [{ root: chord.root, minor: chord.tones.get(3) === 3 }] : []
  })
}

/**
 * One name per key, the one with fewer accidentals: Db, not C#, and C#m, not Dbm.
 * F# and Ebm, which tie, take the usual name. `MUSICAL_KEYS` holds both names, and
 * scoring it would return whichever enharmonic comes first.
 */
const KEY_NAMES: ReadonlyArray<MusicalKey> = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
  "Cm",
  "C#m",
  "Dm",
  "Ebm",
  "Em",
  "Fm",
  "F#m",
  "Gm",
  "G#m",
  "Am",
  "Bbm",
  "Bm",
]

const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

function rotate(profile: ReadonlyArray<number>, tonic: number): ReadonlyArray<number> {
  return Array.from({ length: 12 }, (_, i) => profile[(i - tonic + 12) % 12]!)
}

function pearson(xs: ReadonlyArray<number>, ys: ReadonlyArray<number>): number {
  const n = xs.length
  let sumX = 0,
    sumY = 0,
    sumXY = 0,
    sumX2 = 0,
    sumY2 = 0
  for (let i = 0; i < n; i++) {
    sumX += xs[i]!
    sumY += ys[i]!
    sumXY += xs[i]! * ys[i]!
    sumX2 += xs[i]! * xs[i]!
    sumY2 += ys[i]! * ys[i]!
  }
  const num = n * sumXY - sumX * sumY
  const den = Math.sqrt((n * sumX2 - sumX * sumX) * (n * sumY2 - sumY * sumY))
  if (den === 0) return 0
  return num / den
}

/**
 * Guesses the key a chart was written in from its chords, for a chart saved
 * without one; null when no chord can be read. It uses the Krumhansl-Schmuckler
 * key-finding algorithm: build a pitch-class histogram from the chords' roots,
 * thirds and fifths, then pick the key whose Krumhansl key profile correlates
 * best with it.
 *
 * Krumhansl, C. L. (1990). Cognitive Foundations of Musical Pitch.
 * Oxford University Press.
 */
export function guessKey(text: string): MusicalKey | null {
  return keyOfChords(collectChords(text))
}

/**
 * The key `guessKey` finds for chords given as root pitch classes, named as
 * players write it (`KEY_NAMES`): Ab, not G#.
 */
export function keyOfChords(
  chords: ReadonlyArray<{ readonly root: number; readonly minor: boolean }>,
): MusicalKey | null {
  if (chords.length === 0) return null
  const histogram = Array.from({ length: 12 }, () => 0)
  for (const chord of chords) {
    const root = chord.root
    const thirdInterval = chord.minor ? 3 : 4
    const fifthInterval = 7
    histogram[root]! += 3
    histogram[(root + thirdInterval) % 12]! += 2
    histogram[(root + fifthInterval) % 12]! += 2
  }
  let best: { key: MusicalKey; score: number } | null = null
  for (const key of KEY_NAMES) {
    const isMinor = key.endsWith("m")
    const root = isMinor ? key.slice(0, -1) : key
    const tonic = NOTE_INDEX[root]
    if (tonic === undefined) continue
    const profile = rotate(isMinor ? MINOR_PROFILE : MAJOR_PROFILE, tonic)
    const score = pearson(histogram, profile)
    if (best === null || score > best.score) best = { key, score }
  }
  if (best === null) return null
  return best.key
}
