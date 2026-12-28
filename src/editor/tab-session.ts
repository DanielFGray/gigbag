/**
 * Tab entry on the editor engine: a cursor over one stringed track of a score,
 * and what each key does there. Every change is an engine command, so the
 * engine's history is the only undo (docs/design/score-editor.md). The score
 * comes from alphaTex and is written back as alphaTex.
 *
 * The cursor sits on one beat of the first voice of the track's tab staff, and
 * on one string. Strings are counted as alphaTex and tab readers count them: 1
 * is the highest-sounding string. (alphaTab's model counts from the lowest.)
 */
import { exporter, importer, model, Settings } from "@coderline/alphatab"
import type { ScoreCommand } from "./change.ts"
import {
  appendBar,
  clearNotes,
  insertRest,
  removeBar,
  removeBeat,
  removeNote,
  setDots,
  setDuration,
  setTuplet,
  writeFret,
} from "./commands.ts"
import { ScoreEditor, type ScoreHistoryNode } from "./editor.ts"
import { TECHNIQUE_NAMES, TECHNIQUES, type Technique } from "./tab-techniques.ts"

export interface TabCursor {
  /** The track, as an index into the score's tracks. */
  readonly track: number
  /** The bar, from 0. */
  readonly bar: number
  /** The beat within the bar's first voice, from 0. */
  readonly beat: number
  /** The string: 1 is the highest-sounding. */
  readonly string: number
}

/** Everything a key or button does in the editor. */
export type TabAction =
  | { readonly type: "move"; readonly by: -1 | 1 }
  | { readonly type: "string"; readonly by: -1 | 1 }
  | { readonly type: "select"; readonly bar: number; readonly beat: number; readonly string: number }
  /** A typed digit, at `atMs` on any clock that only moves forward. */
  | { readonly type: "digit"; readonly digit: number; readonly atMs: number }
  | { readonly type: "delete" }
  | { readonly type: "insertBeat" }
  | { readonly type: "duration"; readonly duration: NoteValue }
  | { readonly type: "shorter" }
  | { readonly type: "longer" }
  | { readonly type: "dot" }
  | { readonly type: "triplet" }
  | { readonly type: "rest" }
  | { readonly type: "technique"; readonly technique: Technique }
  | { readonly type: "undo" }
  | { readonly type: "redo" }

/** The note values the editor writes, as alphaTab's `Duration`: 4 is a quarter note. */
export type NoteValue = 1 | 2 | 4 | 8 | 16 | 32 | 64
export const NOTE_VALUES: ReadonlyArray<NoteValue> = [1, 2, 4, 8, 16, 32, 64]

/** Two digits typed this close together are one fret. */
export const JOIN_DIGITS_MS = 600
/** The highest fret the editor writes; a two-digit fret above it starts a new fret instead. */
export const MAX_FRET = 30

/** An empty guitar part in standard tuning, for a new score. */
export const EMPTY_TAB = String.raw`\track "Guitar" \staff {tabs score} \tuning (E4 B3 G3 D3 A2 E2) \ts (4 4) r.4 |`

/**
 * True when the editor can work on `tex`: it is blank, or alphaTab reads it and the track has a stringed staff.
 * A drum or piano part, or text alphaTab cannot read, is left to be edited some other way.
 */
export function canEditAsTab(tex: string, track = 0): boolean {
  try {
    return tabStaff(read(orEmpty(tex)), track) !== null
  } catch {
    return false
  }
}

/** What the cursor is on, for a status line and the toolbar's pressed buttons. */
export interface TabPosition {
  readonly bar: number
  readonly beat: number
  readonly beats: number
  readonly string: number
  /** The string's open note, such as "A2". */
  readonly stringName: string
  readonly strings: number
  readonly duration: NoteValue
  readonly dotted: boolean
  readonly triplet: boolean
  readonly rest: boolean
  /** The fret under the cursor, or null for no note on this string. */
  readonly fret: number | null
  readonly techniques: ReadonlySet<Technique>
}

/**
 * A bar whose beats do not add up to its time signature, with both lengths in
 * ticks (960 to a quarter note). The editor marks these and still lets them be:
 * a bar is often wrong for a while as it is written. The last bar may be
 * short, as it is the one being written, and so may a pickup bar at the start.
 */
export interface BarLength {
  readonly bar: number
  readonly ticks: number
  readonly expected: number
}

/** One step of history as the cursor saw it: where it was before the edit and where the edit left it. */
interface Step {
  readonly before: TabCursor
  readonly after: TabCursor
  /** True for the second digit of a fret: it undoes and redoes together with the first. */
  readonly joined: boolean
}

/**
 * One tab editing session over an alphaTex text: a score, a cursor and the
 * engine's history. {@link TabSession.apply} takes what a key or button does.
 * A blank text starts as an empty guitar part; the constructor throws for a text
 * {@link canEditAsTab} refuses.
 */
export class TabSession {
  private readonly editor: ScoreEditor
  private readonly staff: model.Staff
  private readonly steps = new WeakMap<ScoreHistoryNode, Step>()
  private at: TabCursor
  /**
   * The fret typed last and when, at the cursor, so that a second digit soon
   * after joins it: 1 then 2 is fret 12. `node` is the edit it made, if any.
   * Any other action clears it.
   */
  private typed: { readonly fret: number; readonly atMs: number; readonly node: ScoreHistoryNode | null } | null = null

  constructor(tex: string, track = 0) {
    this.editor = new ScoreEditor(read(orEmpty(tex)), settings)
    const staff = tabStaff(this.editor.score, track)
    if (staff === null) throw new Error(`track ${track} has no tab staff`)
    this.staff = staff
    this.at = { track, bar: 0, beat: 0, string: 1 }
  }

  /** The score being edited; the same object for the whole session. */
  get score(): model.Score {
    return this.editor.score
  }

  get cursor(): TabCursor {
    return this.at
  }

  /** The score as alphaTex. */
  tex(): string {
    return normalize(new exporter.AlphaTexExporter().exportToString(this.score, settings))
  }

  /**
   * Does what a key or button does. True when the score changed; false for a cursor move, and for an action that
   * does not apply where the cursor is (a technique with no note, undo with nothing to undo).
   */
  apply(action: TabAction): boolean {
    if (action.type === "digit") return this.typeDigit(action.digit, action.atMs)
    this.typed = null
    const cursor = this.at
    const { voice, beat, note } = this.under(cursor)
    switch (action.type) {
      case "undo":
        return this.undo()
      case "redo":
        return this.redo()
      case "move":
        return action.by < 0 ? this.moveBack() : this.moveOn()
      case "string":
        this.at = this.clamp({ ...cursor, string: cursor.string + action.by })
        return false
      case "select":
        this.at = this.clamp({ ...cursor, bar: action.bar, beat: action.beat, string: action.string })
        return false
      case "delete":
        return this.remove()
      case "insertBeat":
        return this.edit(insertRest(voice, cursor.beat, beat))
      case "duration":
        return this.edit(setDuration(beat, action.duration as number as model.Duration))
      case "shorter":
      case "longer": {
        const at = NOTE_VALUES.indexOf(beat.duration as number as NoteValue)
        const value = NOTE_VALUES[within((at === -1 ? 2 : at) + (action.type === "shorter" ? 1 : -1), 0, 6)]!
        return this.edit(setDuration(beat, value as number as model.Duration))
      }
      case "dot":
        return this.edit(setDots(beat, beat.dots > 0 ? 0 : 1))
      case "triplet":
        return this.edit(setTuplet(beat, isTriplet(beat) ? null : { numerator: 3, denominator: 2 }))
      case "rest":
        return this.edit(clearNotes(beat))
      case "technique": {
        if (note === null) return false
        const technique = TECHNIQUES[action.technique]
        return this.edit(technique.set(note, !technique.isOn(note)))
      }
    }
  }

  /** What the cursor is on. */
  position(): TabPosition {
    const cursor = this.at
    const { voice, beat, note } = this.under(cursor)
    const tuning = this.staff.tuning
    return {
      bar: cursor.bar,
      beat: cursor.beat,
      beats: voice.beats.length,
      string: cursor.string,
      stringName: model.Tuning.getTextForTuning(tuning[cursor.string - 1]!, true),
      strings: tuning.length,
      duration: (NOTE_VALUES.includes(beat.duration as number as NoteValue) ? beat.duration : 4) as number as NoteValue,
      dotted: beat.dots > 0,
      triplet: isTriplet(beat),
      rest: beat.notes.length === 0,
      fret: note === null || note.isTieDestination ? null : note.fret,
      techniques: new Set(note === null ? [] : TECHNIQUE_NAMES.filter((name) => TECHNIQUES[name].isOn(note))),
    }
  }

  /** The bars of the edited staff whose length is off. */
  barsOffLength(): ReadonlyArray<BarLength> {
    const { bars } = this.staff
    const last = bars.length - 1
    return bars.flatMap((bar, i) => {
      const ticks = voiceTicks(bar.voices[0]!)
      const expected = barTicks(bar.masterBar)
      const short = ticks < expected && i !== last && !(i === 0 && bars.length > 1)
      return ticks > expected || short ? [{ bar: i, ticks, expected }] : []
    })
  }

  private under(cursor: TabCursor) {
    const voice = voiceAt(this.staff, cursor.bar)
    const beat = voice.beats[cursor.beat]!
    const string = modelString(this.staff.tuning.length, cursor.string)
    return { voice, beat, string, note: beat.notes.find((held) => held.string === string) ?? null }
  }

  private clamp(cursor: TabCursor): TabCursor {
    const bar = within(cursor.bar, 0, this.staff.bars.length - 1)
    return {
      track: cursor.track,
      bar,
      beat: within(cursor.beat, 0, voiceAt(this.staff, bar).beats.length - 1),
      string: within(cursor.string, 1, this.staff.tuning.length),
    }
  }

  /** Does one command, and leaves the cursor at `after`, kept inside the score the command made. */
  private edit(command: ScoreCommand, after: TabCursor = this.at, joined = false): boolean {
    const before = this.at
    if (!this.editor.do(command)) return false
    this.at = this.clamp(after)
    this.steps.set(this.editor.head, { before, after: this.at, joined })
    return true
  }

  private undo(): boolean {
    let node = this.editor.head
    if (!node.parent) return false
    while (this.steps.get(node)!.joined) node = node.parent!
    this.editor.jumpTo(node.parent!)
    this.at = this.steps.get(node)!.before
    return true
  }

  private redo(): boolean {
    let node = this.editor.head.activeChild
    if (!node) return false
    while (node.activeChild && this.steps.get(node.activeChild)!.joined) node = node.activeChild
    this.editor.jumpTo(node)
    this.at = this.steps.get(node)!.after
    return true
  }

  private typeDigit(digit: number, atMs: number): boolean {
    const last = this.typed
    const both = last !== null && atMs - last.atMs <= JOIN_DIGITS_MS ? last.fret * 10 + digit : null
    const fret = both !== null && both <= MAX_FRET ? both : digit
    const { beat, string } = this.under(this.at)
    const joined = fret === both && last!.node === this.editor.head
    const changed = this.edit(writeFret(beat, string, fret), this.at, joined)
    this.typed = { fret, atMs, node: changed ? this.editor.head : null }
    return changed
  }

  /**
   * Delete takes the note under the cursor. On a beat with no note on that
   * string, it takes the beat, unless the beat is the bar's only one: an empty
   * bar is then removed, the last bar excepted.
   */
  private remove(): boolean {
    const cursor = this.at
    const { voice, beat, note } = this.under(cursor)
    if (note !== null) return this.edit(removeNote(note))
    if (voice.beats.length > 1) return this.edit(removeBeat(beat))
    if (beat.notes.length > 0 || this.score.masterBars.length === 1) return false
    return this.edit(removeBar(cursor.bar), { ...cursor, beat: 0 })
  }

  private moveBack(): boolean {
    const cursor = this.at
    if (cursor.beat > 0) this.at = { ...cursor, beat: cursor.beat - 1 }
    else if (cursor.bar > 0) {
      const bar = cursor.bar - 1
      this.at = { ...cursor, bar, beat: voiceAt(this.staff, bar).beats.length - 1 }
    }
    return false
  }

  /**
   * Moves to the next beat. At a bar's last beat, a bar with room left gets a new
   * rest of the same length, so writing on runs straight on; a full bar moves
   * to the next bar, and the last bar gets a new one. A beat that is still an
   * empty rest makes nothing new: holding the key does not fill the score.
   */
  private moveOn(): boolean {
    const cursor = this.at
    const { voice, beat } = this.under(cursor)
    const nextBeat = { ...cursor, beat: cursor.beat + 1 }
    const nextBar = { ...cursor, bar: cursor.bar + 1, beat: 0 }
    const blank = beat.isEmpty || beat.notes.length === 0
    if (cursor.beat < voice.beats.length - 1) this.at = nextBeat
    else if (!blank && voiceTicks(voice) + beatTicks(beat) <= barTicks(voice.bar.masterBar)) {
      return this.edit(insertRest(voice, voice.beats.length, beat), nextBeat)
    } else if (cursor.bar < this.score.masterBars.length - 1) this.at = nextBar
    else if (!blank) return this.edit(appendBar(this.staff, beat), nextBar)
    return false
  }
}

/** A quarter note in ticks. */
export const QUARTER_TICKS = 960

function beatTicks(beat: model.Beat): number {
  if (beat.isEmpty) return 0
  const base = (QUARTER_TICKS * 4) / (beat.duration as number)
  const dotted = beat.dots === 1 ? 1.5 : beat.dots === 2 ? 1.75 : 1
  const tuplet = beat.tupletNumerator > 0 ? beat.tupletDenominator / beat.tupletNumerator : 1
  return Math.round(base * dotted * tuplet)
}

const voiceTicks = (voice: model.Voice): number => voice.beats.reduce((sum, beat) => sum + beatTicks(beat), 0)

const barTicks = (masterBar: model.MasterBar): number =>
  (QUARTER_TICKS * 4 * masterBar.timeSignatureNumerator) / masterBar.timeSignatureDenominator

const settings = new Settings()

const orEmpty = (tex: string): string => (tex.trim() === "" ? EMPTY_TAB : tex)

/** The score a text holds. */
export const read = (tex: string): model.Score => importer.ScoreLoader.loadAlphaTex(tex, settings)

/**
 * A text as the exporter writes it once read back. The exporter writes some things only when they change from the
 * beat before, such as the first beat's dynamics, so what it writes for an edited score can read back to a text
 * that differs a little. Writing it a second time gives the text that reads back to itself.
 */
export const normalize = (tex: string): string => new exporter.AlphaTexExporter().exportToString(read(tex), settings)

/** The track's tab staff, or null when the track has no stringed staff. */
export function tabStaff(doc: model.Score, track: number): model.Staff | null {
  const staves = doc.tracks[track]?.staves ?? []
  return staves.find((staff) => staff.isStringed && staff.showTablature) ?? staves.find((s) => s.isStringed) ?? null
}

const voiceAt = (staff: model.Staff, bar: number): model.Voice => staff.bars[bar]!.voices[0]!

const isTriplet = (beat: model.Beat): boolean => beat.tupletNumerator === 3 && beat.tupletDenominator === 2

/** alphaTab's string number for a tab string: the model counts 1 from the lowest string. */
const modelString = (strings: number, tabString: number): number => strings - tabString + 1

const within = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))
