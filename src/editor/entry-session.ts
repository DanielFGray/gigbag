/**
 * Note entry on the editor engine: a cursor over one tab or drum staff of a score,
 * and what each key or pad button does there. Every change is an engine command,
 * so the engine's history is the only undo (docs/design/score-editor.md).
 *
 * The cursor sits on one beat of the first voice of the staff, and on one row: a
 * string, or a drum piece (`rows.ts`). Row 1 is the top one.
 */
import { exporter, importer, model, Settings } from "@coderline/alphatab"
import type { ScoreCommand } from "./change.ts"
import {
  addHit,
  appendBar,
  clearNotes,
  copyBar,
  insertBar,
  insertRest,
  moveNote,
  pasteBar,
  removeBar,
  removeBeat,
  removeNote,
  setDots,
  setDuration,
  setDynamics,
  setTuplet,
  writeBar,
  writeFret,
  type BarCopy,
} from "./commands.ts"
import { ScoreEditor, type ScoreHistoryNode } from "./editor.ts"
import { isOnRow, rowsOf, type Row } from "./rows.ts"
import { TECHNIQUE_NAMES, TECHNIQUES, type Technique } from "./tab-techniques.ts"

export interface EntryCursor {
  /** The track, as an index into the score's tracks. */
  readonly track: number
  /** The bar, from 0. */
  readonly bar: number
  /** The beat within the bar's first voice, from 0. */
  readonly beat: number
  /** The row: 1 is the top one, the highest-sounding string or the highest drum piece. */
  readonly row: number
}

/** A beat of the staff and a row on it. */
export type Slot = Pick<EntryCursor, "bar" | "beat" | "row">

/** Everything a key or button does in the editor. */
export type EntryAction =
  | { readonly type: "move"; readonly by: -1 | 1 }
  | { readonly type: "row"; readonly by: -1 | 1 }
  | ({ readonly type: "select" } & Slot)
  /** A typed digit, at `atMs` on any clock that only moves forward. */
  | { readonly type: "digit"; readonly digit: number; readonly atMs: number }
  /** A fret picked from a pad, on the cursor's string. */
  | { readonly type: "fret"; readonly fret: number }
  /** A drum piece picked from a pad: the hit goes on the cursor's beat, or comes off it. */
  | { readonly type: "hit"; readonly row: number }
  /** Moves the note under the cursor to another beat or string. */
  | { readonly type: "moveNote"; readonly to: Slot }
  | { readonly type: "dynamics"; readonly dynamics: model.DynamicValue }
  | { readonly type: "insertBar" }
  | { readonly type: "deleteBar" }
  | { readonly type: "copyBar" }
  | { readonly type: "pasteBar" }
  /** Writes a copied bar over the bar at `bar`, as accepting a bar of a take does. */
  | { readonly type: "writeBar"; readonly bar: number; readonly copy: BarCopy }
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
    return tabStaff(read(tex), track) !== null
  } catch {
    return false
  }
}

/** What the cursor is on, for a status line and a pad's pressed buttons. */
export interface EntryPosition {
  readonly bar: number
  readonly beat: number
  readonly beats: number
  readonly row: number
  /** The string's open note, such as "A2", or the drum piece. */
  readonly rowName: string
  /** The rows that have a note on this beat. */
  readonly filled: ReadonlySet<number>
  readonly duration: NoteValue
  readonly dotted: boolean
  readonly triplet: boolean
  readonly rest: boolean
  /** The fret under the cursor, or null for no note on this string. */
  readonly fret: number | null
  readonly dynamics: model.DynamicValue
  readonly techniques: ReadonlySet<Technique>
  /** Whether a bar has been copied. */
  readonly canPaste: boolean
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
  readonly before: EntryCursor
  readonly after: EntryCursor
  /** True for the second digit of a fret: it undoes and redoes together with the first. */
  readonly joined: boolean
}

/**
 * One editing session over one staff of a score: a cursor and the engine's
 * history. {@link EntrySession.apply} takes what a key or button does. The score
 * is changed in place. The constructor throws for a track with no tab or drum
 * staff ({@link entryStaff}).
 */
export class EntrySession {
  private readonly editor: ScoreEditor
  private readonly staff: model.Staff
  /** The strings or drum pieces of the staff, the top one first. */
  readonly rows: ReadonlyArray<Row>
  private readonly steps = new WeakMap<ScoreHistoryNode, Step>()
  private at: EntryCursor
  private copied: BarCopy | null = null
  /**
   * The fret typed last and when, at the cursor, so that a second digit soon
   * after joins it: 1 then 2 is fret 12. `node` is the edit it made, if any.
   * Any other action clears it.
   */
  private typed: { readonly fret: number; readonly atMs: number; readonly node: ScoreHistoryNode | null } | null = null

  constructor(score: model.Score, track = 0) {
    this.editor = new ScoreEditor(score, settings)
    const staff = entryStaff(this.editor.score, track)
    if (staff === null) throw new Error(`track ${track} has no tab or drum staff`)
    this.staff = staff
    this.rows = rowsOf(staff)
    this.at = { track, bar: 0, beat: 0, row: 1 }
  }

  /** Whether the staff is a drum staff, whose rows are pieces and not strings. */
  get drums(): boolean {
    return this.staff.isPercussion
  }

  /** The score being edited; the same object for the whole session. */
  get score(): model.Score {
    return this.editor.score
  }

  get cursor(): EntryCursor {
    return this.at
  }

  /** The score as alphaTex. */
  tex(): string {
    return new exporter.AlphaTexExporter().exportToString(this.score, settings)
  }

  /**
   * Does what a key or button does. True when the score changed; false for a cursor move, and for an action that
   * does not apply where the cursor is (a technique with no note, undo with nothing to undo).
   */
  apply(action: EntryAction): boolean {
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
      case "row":
        this.at = this.clamp({ ...cursor, row: cursor.row + action.by })
        return false
      case "select":
        this.at = this.clamp({ ...cursor, bar: action.bar, beat: action.beat, row: action.row })
        return false
      case "fret": {
        const row = this.rows[cursor.row - 1]!
        return row._tag === "String" && this.edit(writeFret(beat, row.string, action.fret))
      }
      case "hit": {
        this.at = this.clamp({ ...cursor, row: action.row })
        const { row, note } = this.under(this.at)
        if (row._tag !== "Piece") return false
        return this.edit(note ? removeNote(note) : addHit(beat, row.articulation))
      }
      case "moveNote": {
        if (note === null) return false
        const to = this.clamp({ ...cursor, ...action.to })
        const { beat: target, row } = this.under(to)
        return this.edit(moveNote(note, target, row._tag === "String" ? row.string : note.string), to)
      }
      case "dynamics":
        return this.edit(setDynamics(beat, action.dynamics))
      case "insertBar":
        return this.edit(insertBar(cursor.bar + 1), { ...cursor, bar: cursor.bar + 1, beat: 0 })
      case "deleteBar":
        if (this.score.masterBars.length === 1) return false
        return this.edit(removeBar(cursor.bar), { ...cursor, beat: 0 })
      case "copyBar":
        this.copied = copyBar(voice.bar)
        return false
      case "pasteBar": {
        if (this.copied === null) return false
        const after = { ...cursor, bar: cursor.bar + 1, beat: 0 }
        return this.edit(pasteBar(this.staff, cursor.bar + 1, this.copied), after)
      }
      case "writeBar":
        return this.edit(writeBar(this.staff, action.bar, action.copy), { ...cursor, bar: action.bar, beat: 0 })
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
        const technique = TECHNIQUES[action.technique]
        if (note === null || (this.drums && !technique.drums)) return false
        return this.edit(technique.set(note, !technique.isOn(note)))
      }
    }
  }

  /** Whether there is a note at a slot. */
  hasNote({ bar, beat, row }: Slot): boolean {
    const notes = this.staff.bars[bar]?.voices[0]?.beats[beat]?.notes ?? []
    const at = this.rows[row - 1]
    return at !== undefined && notes.some((note) => isOnRow(note, at))
  }

  /** What the cursor is on. */
  position(): EntryPosition {
    const cursor = this.at
    const { voice, beat, note, row } = this.under(cursor)
    return {
      bar: cursor.bar,
      beat: cursor.beat,
      beats: voice.beats.length,
      row: cursor.row,
      rowName: row.name,
      filled: new Set(this.rows.flatMap((each, i) => (beat.notes.some((n) => isOnRow(n, each)) ? [i + 1] : []))),
      duration: (NOTE_VALUES.includes(beat.duration as number as NoteValue) ? beat.duration : 4) as number as NoteValue,
      dotted: beat.dots > 0,
      triplet: isTriplet(beat),
      rest: beat.notes.length === 0,
      fret: note === null || note.isTieDestination || !note.isStringed ? null : note.fret,
      dynamics: beat.dynamics,
      techniques: new Set(note === null ? [] : TECHNIQUE_NAMES.filter((name) => TECHNIQUES[name].isOn(note))),
      canPaste: this.copied !== null,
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

  /** The note of a beat on the cursor's row, and what is around it. */
  private under(cursor: EntryCursor) {
    const voice = voiceAt(this.staff, cursor.bar)
    const beat = voice.beats[cursor.beat]!
    const row = this.rows[cursor.row - 1]!
    return { voice, beat, row, note: beat.notes.find((held) => isOnRow(held, row)) ?? null }
  }

  private clamp(cursor: EntryCursor): EntryCursor {
    const bar = within(cursor.bar, 0, this.staff.bars.length - 1)
    return {
      track: cursor.track,
      bar,
      beat: within(cursor.beat, 0, voiceAt(this.staff, bar).beats.length - 1),
      row: within(cursor.row, 1, this.rows.length),
    }
  }

  /** Does one command, and leaves the cursor at `after`, kept inside the score the command made. */
  private edit(command: ScoreCommand, after: EntryCursor = this.at, joined = false): boolean {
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
    const { beat, row } = this.under(this.at)
    if (row._tag !== "String") return false
    const joined = fret === both && last!.node === this.editor.head
    const changed = this.edit(writeFret(beat, row.string, fret), this.at, joined)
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

/** The room a beat takes in its bar, in ticks, as alphaTab works it out: none for a grace note. */
const beatTicks = (beat: model.Beat): number => (beat.isEmpty ? 0 : Math.round(beat.displayDuration))

const voiceTicks = (voice: model.Voice): number => voice.beats.reduce((sum, beat) => sum + beatTicks(beat), 0)

/** The length the time signature gives the bar, a pickup bar included. */
const barTicks = (masterBar: model.MasterBar): number => masterBar.calculateDuration(false)

const settings = new Settings()

const orEmpty = (tex: string): string => (tex.trim() === "" ? EMPTY_TAB : tex)

/** The score a text holds; a blank text is an empty guitar part. */
export const read = (tex: string): model.Score => importer.ScoreLoader.loadAlphaTex(orEmpty(tex), settings)

/** The staff of a track that entry works on: its tab staff, else its drum staff, else null. */
export function entryStaff(doc: model.Score, track: number): model.Staff | null {
  return tabStaff(doc, track) ?? doc.tracks[track]?.staves.find((staff) => staff.isPercussion) ?? null
}

/** The track's tab staff, or null when the track has no stringed staff. */
export function tabStaff(doc: model.Score, track: number): model.Staff | null {
  const staves = doc.tracks[track]?.staves ?? []
  return staves.find((staff) => staff.isStringed && staff.showTablature) ?? staves.find((s) => s.isStringed) ?? null
}

const voiceAt = (staff: model.Staff, bar: number): model.Voice => staff.bars[bar]!.voices[0]!

const isTriplet = (beat: model.Beat): boolean => beat.tupletNumerator === 3 && beat.tupletDenominator === 2

const within = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))
