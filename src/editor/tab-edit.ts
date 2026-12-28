import { exporter, importer, model, Settings } from "@coderline/alphatab"

/**
 * Editing a guitar part as tab: the state is an alphaTex text and a cursor, and
 * each command turns one state into the next. The text is the only document:
 * a command reads it into alphaTab's own score model, changes that, and writes
 * it back with alphaTab's alphaTex exporter. alphaTab keeps everything it can
 * read, including the other tracks, and a text the exporter wrote reads back to
 * itself, so a command that changes nothing returns the same text.
 *
 * The cursor sits on one beat of the first voice of the track's tab staff, and
 * on one string. Strings are counted as alphaTex and tab readers count them: 1
 * is the highest-sounding string. (alphaTab's model counts from the lowest.)
 */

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

export interface TabState {
  readonly tex: string
  readonly cursor: TabCursor
  /**
   * The fret typed last and when, at the cursor, so that a second digit soon
   * after joins it: 1 then 2 is fret 12. Any other command clears it.
   */
  readonly typed: { readonly fret: number; readonly atMs: number } | null
}

/** What a technique command toggles on the note under the cursor. */
export type Technique = "hammer" | "slide" | "bend" | "vibrato" | "palmMute" | "dead" | "tie" | "harmonic"

export type TabCommand =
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

/** The note values the editor writes, as alphaTab's `Duration`: 4 is a quarter note. */
export type NoteValue = 1 | 2 | 4 | 8 | 16 | 32 | 64
export const NOTE_VALUES: ReadonlyArray<NoteValue> = [1, 2, 4, 8, 16, 32, 64]

/** Two digits typed this close together are one fret. */
export const JOIN_DIGITS_MS = 600
/** The highest fret the editor writes; a two-digit fret above it starts a new fret instead. */
export const MAX_FRET = 30

/** An empty guitar part in standard tuning, for a new score. */
export const EMPTY_TAB = String.raw`\track "Guitar" \staff {tabs score} \tuning (E4 B3 G3 D3 A2 E2) \ts (4 4) r.4 |`

/** The state to start editing `tex` from. A blank text starts as an empty guitar part. */
export const initialState = (tex: string, track = 0): TabState => ({
  tex: normalize(tex.trim() === "" ? EMPTY_TAB : tex),
  cursor: { track, bar: 0, beat: 0, string: 1 },
  typed: null,
})

/**
 * True when the editor can work on `tex`: it is blank, or alphaTab reads it and the track has a stringed staff.
 * A drum or piano part, or text alphaTab cannot read, is left to be edited some other way.
 */
export function canEditAsTab(tex: string, track = 0): boolean {
  if (tex.trim() === "") return true
  try {
    return tabStaff(read(tex), track) !== null
  } catch {
    return false
  }
}

/**
 * The state after `command`. A command that does not apply here (a technique
 * with no note under the cursor, a move past the first beat) returns the state
 * with its cursor clamped and nothing else changed.
 */
export function applyCommand(state: TabState, command: TabCommand): TabState {
  const doc = read(state.tex)
  const staff = tabStaff(doc, state.cursor.track)
  if (staff === null) return state
  const cursor = clamp(staff, state.cursor)
  const typed = command.type === "digit" ? state.typed : null
  const next = run(doc, staff, { ...state, cursor, typed }, command)
  return next ?? { ...state, cursor, typed }
}

function run(doc: model.Score, staff: model.Staff, state: TabState, command: TabCommand): TabState | null {
  const { cursor } = state
  const strings = staff.tuning.length
  const voice = voiceAt(staff, cursor.bar)
  const beat = voice.beats[cursor.beat]!
  switch (command.type) {
    case "move":
      return command.by < 0 ? moveBack(staff, state) : moveOn(doc, staff, state)
    case "string":
      return { ...state, cursor: { ...cursor, string: within(cursor.string + command.by, 1, strings) } }
    case "select":
      return {
        ...state,
        cursor: clamp(staff, { ...cursor, bar: command.bar, beat: command.beat, string: command.string }),
      }
    case "digit":
      return typeDigit(doc, staff, state, command.digit, command.atMs)
    case "delete":
      return remove(doc, staff, state)
    case "insertBeat": {
      place(voice, cursor.beat, restLike(beat))
      return write(doc, state, cursor)
    }
    case "duration":
      return edit(doc, state, beat, () => (beat.duration = command.duration as number as model.Duration))
    case "shorter":
    case "longer": {
      const at = NOTE_VALUES.indexOf(beat.duration as number as NoteValue)
      const value = NOTE_VALUES[within((at === -1 ? 2 : at) + (command.type === "shorter" ? 1 : -1), 0, 6)]!
      return edit(doc, state, beat, () => (beat.duration = value as number as model.Duration))
    }
    case "dot":
      return edit(doc, state, beat, () => (beat.dots = beat.dots > 0 ? 0 : 1))
    case "triplet":
      return edit(doc, state, beat, () => {
        const on = beat.tupletNumerator === 3 && beat.tupletDenominator === 2
        beat.tupletNumerator = on ? -1 : 3
        beat.tupletDenominator = on ? -1 : 2
      })
    case "rest":
      return edit(doc, state, beat, () => {
        // removeNote takes the note out of `notes`, so take the first until none are left.
        while (beat.notes.length > 0) beat.removeNote(beat.notes[0]!)
      })
    case "technique": {
      const note = beat.getNoteOnString(modelString(strings, cursor.string))
      return note === null ? null : edit(doc, state, beat, () => toggle(note, command.technique))
    }
  }
}

/** Runs `change` on a beat that may still be an empty placeholder, then writes the score. */
function edit(doc: model.Score, state: TabState, beat: model.Beat, change: () => void): TabState {
  beat.isEmpty = false
  change()
  return write(doc, state, state.cursor)
}

function typeDigit(doc: model.Score, staff: model.Staff, state: TabState, digit: number, atMs: number): TabState {
  const joined =
    state.typed !== null && atMs - state.typed.atMs <= JOIN_DIGITS_MS ? state.typed.fret * 10 + digit : null
  const fret = joined !== null && joined <= MAX_FRET ? joined : digit
  const beat = voiceAt(staff, state.cursor.bar).beats[state.cursor.beat]!
  const string = modelString(staff.tuning.length, state.cursor.string)
  const existing = beat.getNoteOnString(string)
  beat.isEmpty = false
  if (existing === null) {
    const note = new model.Note()
    note.string = string
    note.fret = fret
    beat.addNote(note)
  } else {
    // A tied note takes its fret from the note it is tied to, so the tie goes first, at both ends.
    if (existing.tieOrigin !== null) existing.tieOrigin.tieDestination = null
    existing.tieOrigin = null
    existing.isTieDestination = false
    existing.fret = fret
    existing.isDead = false
  }
  return { ...write(doc, state, state.cursor), typed: { fret, atMs } }
}

/**
 * Delete takes the note under the cursor. On a beat with no note on that
 * string, it takes the beat, unless the beat is the bar's only one: an empty
 * bar is then removed, the last bar excepted.
 */
function remove(doc: model.Score, staff: model.Staff, state: TabState): TabState | null {
  const { cursor } = state
  const voice = voiceAt(staff, cursor.bar)
  const beat = voice.beats[cursor.beat]!
  const note = beat.getNoteOnString(modelString(staff.tuning.length, cursor.string))
  if (note !== null) {
    beat.removeNote(note)
    return write(doc, state, cursor)
  }
  if (voice.beats.length > 1) {
    voice.beats.splice(cursor.beat, 1)
    return write(doc, state, { ...cursor, beat: Math.min(cursor.beat, voice.beats.length - 1) })
  }
  if (beat.notes.length > 0 || doc.masterBars.length === 1) return null
  removeBar(doc, cursor.bar)
  const bar = Math.min(cursor.bar, doc.masterBars.length - 1)
  return write(doc, state, { ...cursor, bar, beat: 0 })
}

function moveBack(staff: model.Staff, state: TabState): TabState | null {
  const { cursor } = state
  if (cursor.beat > 0) return { ...state, cursor: { ...cursor, beat: cursor.beat - 1 } }
  if (cursor.bar === 0) return null
  const bar = cursor.bar - 1
  return { ...state, cursor: { ...cursor, bar, beat: voiceAt(staff, bar).beats.length - 1 } }
}

/**
 * Moves to the next beat. At a bar's last beat, a bar with room left gets a new
 * rest of the same length, so writing on runs straight on; a full bar moves
 * to the next bar, and the last bar gets a new one. A beat that is still an
 * empty rest makes nothing new: holding the key does not fill the score.
 */
function moveOn(doc: model.Score, staff: model.Staff, state: TabState): TabState | null {
  const { cursor } = state
  const voice = voiceAt(staff, cursor.bar)
  const beat = voice.beats[cursor.beat]!
  if (cursor.beat < voice.beats.length - 1) return { ...state, cursor: { ...cursor, beat: cursor.beat + 1 } }
  const blank = beat.isEmpty || beat.notes.length === 0
  if (!blank && voiceTicks(voice) + beatTicks(beat) <= barTicks(doc.masterBars[cursor.bar]!)) {
    place(voice, voice.beats.length, restLike(beat))
    return write(doc, state, { ...cursor, beat: cursor.beat + 1 })
  }
  if (cursor.bar < doc.masterBars.length - 1) return { ...state, cursor: { ...cursor, bar: cursor.bar + 1, beat: 0 } }
  if (blank) return null
  appendBar(doc, staff, beat)
  return write(doc, state, { ...cursor, bar: cursor.bar + 1, beat: 0 })
}

/** A new bar at the end, in the meter of the last, with a rest in the edited staff and nothing elsewhere. */
function appendBar(doc: model.Score, edited: model.Staff, like: model.Beat): void {
  const last = doc.masterBars.at(-1)!
  const masterBar = new model.MasterBar()
  masterBar.timeSignatureNumerator = last.timeSignatureNumerator
  masterBar.timeSignatureDenominator = last.timeSignatureDenominator
  masterBar.timeSignatureCommon = last.timeSignatureCommon
  doc.addMasterBar(masterBar)
  for (const track of doc.tracks) {
    for (const staff of track.staves) {
      const previous = staff.bars.at(-1)!
      const bar = new model.Bar()
      bar.clef = previous.clef
      bar.clefOttava = previous.clefOttava
      bar.keySignature = previous.keySignature
      bar.keySignatureType = previous.keySignatureType
      staff.addBar(bar)
      for (let v = 0; v < Math.max(1, previous.voices.length); v++) {
        const voice = new model.Voice()
        bar.addVoice(voice)
        voice.addBeat(staff === edited && v === 0 ? restLike(like) : emptyBeat())
      }
    }
  }
}

function removeBar(doc: model.Score, index: number): void {
  doc.masterBars.splice(index, 1)
  for (const track of doc.tracks) for (const staff of track.staves) staff.bars.splice(index, 1)
  doc.masterBars.forEach((masterBar, i) => {
    masterBar.index = i
    masterBar.previousMasterBar = doc.masterBars[i - 1] ?? null
    masterBar.nextMasterBar = doc.masterBars[i + 1] ?? null
  })
  for (const track of doc.tracks) {
    for (const staff of track.staves) {
      staff.bars.forEach((bar, i) => {
        bar.index = i
        bar.previousBar = staff.bars[i - 1] ?? null
        bar.nextBar = staff.bars[i + 1] ?? null
      })
    }
  }
}

/** Puts `beat` into `voice` at `index`; finishing the score numbers and links the beats. */
function place(voice: model.Voice, index: number, beat: model.Beat): void {
  beat.voice = voice
  voice.beats.splice(index, 0, beat)
}

/** A placeholder that holds a voice's place in a bar without being a rest. */
function emptyBeat(): model.Beat {
  const beat = new model.Beat()
  beat.isEmpty = true
  return beat
}

/** A rest as long as `beat`, with its dots and tuplet. */
function restLike(beat: model.Beat): model.Beat {
  const rest = new model.Beat()
  rest.isEmpty = false
  rest.duration = beat.duration
  rest.dots = beat.dots
  rest.tupletNumerator = beat.tupletNumerator
  rest.tupletDenominator = beat.tupletDenominator
  return rest
}

function toggle(note: model.Note, technique: Technique): void {
  switch (technique) {
    case "hammer":
      note.isHammerPullOrigin = !note.isHammerPullOrigin
      return
    case "slide":
      note.slideOutType =
        note.slideOutType === model.SlideOutType.None ? model.SlideOutType.Legato : model.SlideOutType.None
      return
    case "bend":
      if (note.bendType === model.BendType.None) {
        note.bendType = model.BendType.Bend
        note.bendPoints = []
        // A full step: bend values count quarter tones.
        note.addBendPoint(new model.BendPoint(0, 0))
        note.addBendPoint(new model.BendPoint(model.BendPoint.MaxPosition, 4))
      } else {
        note.bendType = model.BendType.None
        note.bendPoints = null
      }
      return
    case "vibrato":
      note.vibrato = note.vibrato === model.VibratoType.None ? model.VibratoType.Slight : model.VibratoType.None
      return
    case "palmMute":
      note.isPalmMute = !note.isPalmMute
      return
    case "dead":
      note.isDead = !note.isDead
      return
    case "tie":
      note.isTieDestination = !note.isTieDestination
      return
    case "harmonic":
      note.harmonicType =
        note.harmonicType === model.HarmonicType.None ? model.HarmonicType.Natural : model.HarmonicType.None
      return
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

export function positionOf(state: TabState): TabPosition | null {
  const doc = read(state.tex)
  const staff = tabStaff(doc, state.cursor.track)
  if (staff === null) return null
  const cursor = clamp(staff, state.cursor)
  const voice = voiceAt(staff, cursor.bar)
  const beat = voice.beats[cursor.beat]!
  const strings = staff.tuning.length
  const note = beat.getNoteOnString(modelString(strings, cursor.string))
  return {
    bar: cursor.bar,
    beat: cursor.beat,
    beats: voice.beats.length,
    string: cursor.string,
    stringName: model.Tuning.getTextForTuning(staff.tuning[cursor.string - 1]!, true),
    strings,
    duration: (NOTE_VALUES.includes(beat.duration as number as NoteValue) ? beat.duration : 4) as number as NoteValue,
    dotted: beat.dots > 0,
    triplet: beat.tupletNumerator === 3 && beat.tupletDenominator === 2,
    rest: beat.notes.length === 0,
    fret: note === null || note.isTieDestination ? null : note.fret,
    techniques: new Set(note === null ? [] : techniquesOf(note)),
  }
}

function techniquesOf(note: model.Note): Array<Technique> {
  const on: Array<Technique> = []
  if (note.isHammerPullOrigin) on.push("hammer")
  if (note.slideOutType !== model.SlideOutType.None) on.push("slide")
  if (note.bendType !== model.BendType.None) on.push("bend")
  if (note.vibrato !== model.VibratoType.None) on.push("vibrato")
  if (note.isPalmMute) on.push("palmMute")
  if (note.isDead) on.push("dead")
  if (note.isTieDestination) on.push("tie")
  if (note.harmonicType !== model.HarmonicType.None) on.push("harmonic")
  return on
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

export function barsOffLength(state: TabState): ReadonlyArray<BarLength> {
  const doc = read(state.tex)
  const staff = tabStaff(doc, state.cursor.track)
  if (staff === null) return []
  const last = staff.bars.length - 1
  return staff.bars.flatMap((bar, i) => {
    const ticks = voiceTicks(bar.voices[0]!)
    const expected = barTicks(doc.masterBars[i]!)
    const short = ticks < expected && i !== last && !(i === 0 && staff.bars.length > 1)
    return ticks > expected || short ? [{ bar: i, ticks, expected }] : []
  })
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

/** The score a text holds. */
export const read = (tex: string): model.Score => importer.ScoreLoader.loadAlphaTex(tex, settings)

/** A text as the exporter writes it, so that the first edit does not show as a change of every line. */
export const normalize = (tex: string): string => new exporter.AlphaTexExporter().exportToString(read(tex), settings)

/**
 * The edited score as text. The exporter writes some things only when they
 * change from the beat before, such as the first beat's dynamics, so an edit
 * can leave a text that writes a little differently once read back. Writing it
 * a second time gives the text that reads back to itself.
 */
function write(doc: model.Score, state: TabState, cursor: TabCursor): TabState {
  doc.finish(settings)
  return { ...state, tex: normalize(new exporter.AlphaTexExporter().exportToString(doc, settings)), cursor }
}

/** The track's tab staff, or null when the track has no stringed staff. */
export function tabStaff(doc: model.Score, track: number): model.Staff | null {
  const staves = doc.tracks[track]?.staves ?? []
  return staves.find((staff) => staff.isStringed && staff.showTablature) ?? staves.find((s) => s.isStringed) ?? null
}

const voiceAt = (staff: model.Staff, bar: number): model.Voice => staff.bars[bar]!.voices[0]!

function clamp(staff: model.Staff, cursor: TabCursor): TabCursor {
  const bar = within(cursor.bar, 0, staff.bars.length - 1)
  return {
    track: cursor.track,
    bar,
    beat: within(cursor.beat, 0, voiceAt(staff, bar).beats.length - 1),
    string: within(cursor.string, 1, staff.tuning.length),
  }
}

/** alphaTab's string number for a tab string: the model counts 1 from the lowest string. */
const modelString = (strings: number, tabString: number): number => strings - tabString + 1

const within = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))
