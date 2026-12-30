/**
 * What a score asks a player to play, in time: each moment one or more notes
 * start, with their pitches, in milliseconds from the start of a run of bars.
 * The score practice view pairs these with the notes the click engine hears.
 *
 * alphaTab's MIDI generator does the reading, so the onsets follow playback
 * exactly: repeats and alternate endings in play order, tied notes as one
 * note, grace notes before their beat, strums, and tempo changes.
 */
import { midi, model } from "@coderline/alphatab"
import { countInBeats } from "../click/click.ts"
import type { Click, Clicks } from "../click/clicks.ts"
import { MERGE_SECONDS } from "../click/listener.ts"
import { beatGroups, clickOptionsOfTimeSignature } from "../click/timing.ts"
import { type BarSpan, barTimeSignature, TICKS_PER_QUARTER, ticksPerBeatOf } from "./score-bars.ts"

export type ScoreOnset = {
  /**
   * When the notes start, in ms after the first beat of the run at the
   * practice speed, like the click engine's `Note.atMs`. A strum starts at its
   * first string; a grace note before the run's first beat is negative.
   */
  readonly atMs: number
  /** The MIDI keys that start here, low to high. */
  readonly pitches: ReadonlyArray<number>
  /** How long the longest of them sounds, in ms at the practice speed; a tie lengthens it. */
  readonly durationMs: number
  /**
   * The written beats these notes come from: one per voice and staff that
   * starts an attack here, or re-strikes a held note here (a trill or tremolo).
   * A beat that only rings on is not listed.
   */
  readonly beats: ReadonlyArray<model.Beat>
  /**
   * Whether these notes may start without an attack a mic can hear: every one
   * that starts here is a hammer-on or pull-off destination, a slide's
   * destination, tapped or slurred. A slide in from nowhere is picked.
   */
  readonly legato: boolean
  /** The onset's position in MIDI ticks in alphaTab's played timeline: the tick `atMs` reads through the run's tempo map and speed. */
  readonly tick: number
  /** The onset's offset in MIDI ticks from the start of the played bar slice it sounds in; it measures the slice, not the onset's written bar (a grace note before a bar line sounds in the previous slice, near its end). */
  readonly barTick: number
}

export type ScoreOnsetOptions = {
  /** The track's index in `score.tracks`. All its staves and voices count. */
  readonly track: number
  /**
   * Master bars, counted from 0. The run starts the first time playback
   * enters `first` and ends the first time it leaves `last`, so a repeat
   * inside the run plays as written, and a run inside a repeat plays once.
   * Left out, the run is the whole score as it plays, a repeat at its end included.
   */
  readonly bars?: BarSpan
  /** The practice speed: 1 is the score's tempo, 0.5 half of it. */
  readonly speed: number
}

/** The onsets of `track` over `bars`, in play order. Empty when the run never plays. */
export function scoreOnsets(score: model.Score, options: ScoreOnsetOptions): ReadonlyArray<ScoreOnset> {
  const run = playRun(score, options)
  if (run === undefined) return []
  const { played, slices, from, to, time } = run
  const { track } = options
  const slurred = beatsUnderSlurs(score.tracks[track])
  const onsets: Array<ScoreOnset> = []
  // A grace note before a bar's first beat sounds in the previous bar's slice:
  // look one slice either side, and keep the onsets whose beats belong to the run.
  for (let i = Math.max(0, from - 1); i <= Math.min(slices.length - 1, to + 1); i++) {
    const slice = slices[i]!
    for (const beatSlice of beatSlicesOf(slice)) {
      const start = slice.start + beatSlice.start
      const end = slice.start + beatSlice.end
      const notes = played.notes.filter((note) => note.start >= start && note.start < end)
      // A beat of rests or of tied notes starts nothing.
      if (notes.length === 0) continue
      const sounded = soundedBeats(beatSlice, track, notes)
      const beats = sounded.map(({ beat }) => beat)
      const home = beats.some((beat) => beat.voice.bar.index !== slice.masterBar.index) ? i + 1 : i
      if (beats.length === 0 || home < from || home > to) continue
      const first = Math.min(...notes.map((note) => note.start))
      const starting = sounded
        .filter(({ starts }) => starts)
        .flatMap(({ beat }) => beat.notes)
        .filter((note) => !note.isTieDestination)
      onsets.push({
        atMs: time(first),
        pitches: [...new Set(notes.map((note) => note.key))].sort((a, b) => a - b),
        durationMs: Math.max(...notes.map((note) => time(note.start + note.length) - time(note.start))),
        beats,
        // A re-strike of a held note (a trill, a tremolo) is an attack, not legato.
        legato:
          !sounded.some(({ starts }) => !starts) &&
          starting.length > 0 &&
          starting.every((note) => isLegato(note, slurred)),
        tick: start,
        barTick: beatSlice.start,
      })
    }
  }
  return onsets
}

/** Onsets that the listener hears as one note, in time order: each within MERGE_SECONDS of the group's first. */
export function attackGroups(written: ReadonlyArray<ScoreOnset>): ReadonlyArray<ReadonlyArray<ScoreOnset>> {
  const groups: Array<Array<ScoreOnset>> = []
  for (const onset of [...written].sort((a, b) => a.atMs - b.atMs)) {
    const last = groups.at(-1)
    if (last === undefined || onset.atMs - last[0]!.atMs >= MERGE_SECONDS * 1000) groups.push([onset])
    else last.push(onset)
  }
  return groups
}

/**
 * The click for a run of `bars` at `speed`, as the score counts it: each bar's
 * meter gives its clicks (`clickOptionsOfTimeSignature`: a compound meter
 * clicks dotted beats), the first of each bar and of each beat group
 * (`beatGroups`, from the score's beaming when it writes one) accented, and
 * the tempo map gives their times, through repeats and tempo changes as
 * alphaTab plays them. The count-in is `countInBeats` of the first bar's
 * clicks, accented as that bar, at the run's opening tempo, and the run starts
 * one count-in beat after its last click, where `scoreOnsets` counts from. The
 * clicks end with the run. Undefined when the run never plays.
 *
 * A pick-up bar's clicks are counted back from its end, so they fall on the
 * beats of the full bar it stands for, and none is accented. A run that opens
 * with one counts in as a drummer would: the count-in is short by the
 * pick-up's whole beats, so the bar after the pick-up starts on the beat after
 * a whole number of count-in bars. An off-beat pick-up starts between clicks.
 */
export function scoreClicks(score: model.Score, options: ScoreOnsetOptions): Clicks | undefined {
  const run = playRun(score, options)
  if (run === undefined) return undefined
  const { slices, first, from, to, time } = run
  const opening = clickOfBar(first)
  const secondsPerBeat = time(first.start + opening.ticksPerClick) / 1000
  const minCountIn = countInBeats(opening.beatsPerBar)
  const pickUpTicks = first.masterBar.isAnacrusis ? first.end - first.start : 0
  const pickUpBeats = Math.floor(pickUpTicks / opening.ticksPerClick)
  const extraBars = Math.max(0, Math.ceil((4 - (minCountIn - pickUpBeats)) / opening.beatsPerBar))
  const fullCountIn = minCountIn + extraBars * opening.beatsPerBar
  const beats = fullCountIn - pickUpBeats
  const startSeconds = fullCountIn * secondsPerBeat - time(first.start + pickUpTicks) / 1000
  const clicks: ReadonlyArray<Click> = slices.slice(from, to + 1).flatMap((slice) => {
    const { accents } = clickOfBar(slice)
    return clickTicksOf(slice).map((tick, n) => ({
      seconds: startSeconds + time(tick) / 1000,
      accent: !slice.masterBar.isAnacrusis && accents.includes(n),
    }))
  })
  return {
    countIn: { beats, beatsPerBar: opening.beatsPerBar, accents: opening.accents, secondsPerBeat },
    startSeconds,
    clicks,
  }
}

/** One bar as the run plays it; a repeat lists its bar once for each pass. Times are ms after the run's first beat. */
export type RunBar = {
  /** The master bar, counted from 0. */
  readonly bar: number
  readonly startMs: number
  readonly endMs: number
  /** Where the click falls in this bar. */
  readonly beatsMs: ReadonlyArray<number>
}

/** The bars of a run in play order, counted like `scoreOnsets`; the last one's `endMs` is where the run ends. */
export function scoreRunBars(score: model.Score, options: ScoreOnsetOptions): ReadonlyArray<RunBar> {
  const run = playRun(score, options)
  if (run === undefined) return []
  const { slices, from, to, time } = run
  return slices.slice(from, to + 1).map((slice) => ({
    bar: slice.masterBar.index,
    startMs: time(slice.start),
    endMs: time(slice.end),
    beatsMs: clickTicksOf(slice).map(time),
  }))
}

/** The ticks a bar's clicks fall on. A pick-up bar's are counted back from its end. */
function clickTicksOf(slice: midi.MasterBarTickLookup): ReadonlyArray<number> {
  const { beatsPerBar, ticksPerClick } = clickOfBar(slice)
  const length = slice.end - slice.start
  const first = slice.masterBar.isAnacrusis ? length % ticksPerClick : 0
  const count = Math.min(beatsPerBar, Math.ceil((length - first) / ticksPerClick))
  return Array.from({ length: count }, (_, n) => slice.start + first + n * ticksPerClick)
}

/** A bar's clicks: how many, how far apart in ticks, and which are accented. */
function clickOfBar({ masterBar: bar }: midi.MasterBarTickLookup) {
  const meter = barTimeSignature(bar)
  const { beatsPerBar } = clickOptionsOfTimeSignature(meter)
  const ticksPerClick = ticksPerBeatOf(meter)
  const groups = beatGroups(meter).map((sixteenths) => (sixteenths * TICKS_PER_QUARTER) / 4)
  // Groups of one click each would accent every click.
  const starts = groups.every((ticks) => ticks <= ticksPerClick) ? [0] : startsOf(groups)
  const accents = Array.from({ length: beatsPerBar }, (_, n) => n).filter((n) => starts.includes(n * ticksPerClick))
  return { beatsPerBar, ticksPerClick, accents }
}

const startsOf = (lengths: ReadonlyArray<number>): ReadonlyArray<number> =>
  lengths.map((_, i) => lengths.slice(0, i).reduce((sum, length) => sum + length, 0))

/**
 * alphaTab's playback of `track`, the slices of the run of `bars` in it, and
 * the time of a tick in ms after the run's first beat at `speed`.
 */
function playRun(score: model.Score, { track, bars, speed }: ScoreOnsetOptions) {
  const played = playScore(score, track)
  const slices = played.masterBars
  const from = bars === undefined ? 0 : slices.findIndex((slice) => slice.masterBar.index === bars.first)
  if (from === -1) return undefined
  const to =
    bars === undefined
      ? slices.length - 1
      : slices.findIndex((slice, i) => i >= from && slice.masterBar.index === bars.last)
  if (to === -1) return undefined
  const first = slices[from]
  if (first === undefined) return undefined
  const msAt = tickToMs(played.tempos)
  const zero = msAt(first.start)
  return { played, slices, first, from, to, time: (tick: number) => (msAt(tick) - zero) / speed }
}

type PlayedNote = { readonly start: number; readonly length: number; readonly key: number }
type TempoChange = { readonly tick: number; readonly bpm: number }

/** alphaTab's playback of the score: the notes of `track`, the tempo changes, and the slices in play order. */
function playScore(score: model.Score, track: number) {
  const notes: Array<PlayedNote> = []
  const tempos: Array<TempoChange> = []
  const generator = new midi.MidiFileGenerator(score, null, {
    addNote: (noteTrack, start, length, key) => {
      if (noteTrack === track) notes.push({ start, length, key })
    },
    addTempo: (tick, bpm) => {
      tempos.push({ tick, bpm })
    },
    addTimeSignature: () => {},
    addRest: () => {},
    addControlChange: () => {},
    addProgramChange: () => {},
    addNoteBend: () => {},
    addBend: () => {},
    finishTrack: () => {},
    addTickShift: () => {},
    addMetronome: () => {},
  })
  generator.generate()
  return { notes, tempos, masterBars: generator.tickLookup.masterBars }
}

/** A master bar slice's beat slices, in order. Their ticks are counted from the slice's start. */
function beatSlicesOf(slice: midi.MasterBarTickLookup): ReadonlyArray<midi.BeatTickLookup> {
  const out: Array<midi.BeatTickLookup> = []
  for (let beat = slice.firstBeat; beat !== null; beat = beat === slice.lastBeat ? null : beat.nextBeat) out.push(beat)
  return out
}

/** A written beat that sounds an attack in a beat slice, and whether it starts here rather than re-strikes a held note. */
type SoundedBeat = { readonly beat: model.Beat; readonly starts: boolean }

/**
 * The written beats of `track` that attack in a beat slice: beats starting an
 * attack here, then held beats whose trill, tremolo, ornament or rasgueado
 * re-strikes a note here. Beats that only ring on, rests and tied notes sound
 * nothing here.
 */
const soundedBeats = (
  slice: midi.BeatTickLookup,
  track: number,
  notes: ReadonlyArray<PlayedNote>,
): ReadonlyArray<SoundedBeat> => {
  const items = slice.highlightedBeats.filter((item) => trackOf(item.beat) === track)
  const starts = items
    .filter((item) => item.playbackStart >= slice.start && item.playbackStart < slice.end && attacks(item.beat))
    .map((item): SoundedBeat => ({ beat: item.beat, starts: true }))
  const restarts = items
    .filter((item) => item.playbackStart < slice.start && reStrikes(item.beat, notes))
    .map((item): SoundedBeat => ({ beat: item.beat, starts: false }))
  return [...starts, ...restarts]
}

/** Whether alphaTab's generator starts at least one note from `beat`. */
const attacks = (beat: model.Beat): boolean =>
  !beat.isRest &&
  (beat.deadSlapped ||
    beat.isTremolo ||
    beat.hasRasgueado ||
    beat.notes.some(
      (note) =>
        (note.isTrill && !beat.voice.bar.staff.isPercussion) ||
        note.ornament !== model.NoteOrnament.None ||
        (!note.isTieDestination &&
          (note.slideOrigin === null || note.slideOrigin.slideOutType !== model.SlideOutType.Legato)),
    ))

/** Whether a held beat's effect produces another note in this slice. */
const reStrikes = (beat: model.Beat, notes: ReadonlyArray<PlayedNote>): boolean => {
  if (beat.isRest) return false
  if (!beat.isTremolo && !beat.hasRasgueado && !beat.notes.some(hasReStrike)) return false
  const keys = reStrikeKeys(beat)
  return notes.some((note) => keys.has(note.key))
}

const hasReStrike = (note: model.Note): boolean => note.isTrill || note.ornament !== model.NoteOrnament.None

/** The MIDI keys a held beat's re-strikes sound. */
function reStrikeKeys(beat: model.Beat): ReadonlySet<number> {
  const keys = new Set<number>()
  for (const note of beat.notes) {
    const key = note.calculateRealValue(true, true)
    if (beat.isTremolo || beat.hasRasgueado) keys.add(key)
    if (note.isTrill) {
      keys.add(key)
      keys.add(note.stringTuning + note.trillFret)
    }
    if (note.ornament !== model.NoteOrnament.None) {
      keys.add(key)
      keys.add(key - 1)
      keys.add(key + (ORNAMENT_UP[key % 12] ?? 2))
    }
  }
  return keys
}

/** alphaTab's ornament steps up by pitch class (down is always one semitone). */
const ORNAMENT_UP = [2, 2, 2, 1, 1, 2, 2, 2, 2, 2, 1, 1] as const

const isLegato = (note: model.Note, slurred: ReadonlySet<model.Beat>): boolean =>
  note.isHammerPullDestination ||
  note.slideOrigin !== null ||
  note.isLeftHandTapped ||
  note.beat.tap ||
  note.beat.isLegatoDestination ||
  slurred.has(note.beat)

/** The beats a slur passes over or ends on. alphaTab marks only the one note it ends on. */
function beatsUnderSlurs(track: model.Track | undefined): ReadonlySet<model.Beat> {
  const under = new Set<model.Beat>()
  const notes = (track?.staves ?? [])
    .flatMap((staff) => staff.bars)
    .flatMap((bar) => bar.voices)
    .flatMap((voice) => voice.beats)
    .flatMap((beat) => beat.notes)
  // From each end: it keeps its own origin, while an origin keeps only one of its ends.
  for (const { beat: end, slurOrigin } of notes) {
    if (slurOrigin === null) continue
    under.add(end)
    let next = slurOrigin.beat.nextBeat
    while (next !== null && next.absolutePlaybackStart < end.absolutePlaybackStart) {
      under.add(next)
      next = next.nextBeat
    }
  }
  return under
}

const trackOf = (beat: model.Beat): number => beat.voice.bar.staff.track.index

/** Milliseconds since tick 0 at each tick, through the tempo changes (sorted by tick, the first at 0). */
function tickToMs(tempos: ReadonlyArray<TempoChange>): (tick: number) => number {
  const changes = [...tempos].sort((a, b) => a.tick - b.tick)
  return (tick) => {
    let ms = 0
    let at = 0
    let bpm = changes[0]?.bpm ?? DEFAULT_BPM
    for (const change of changes) {
      if (change.tick >= tick) break
      ms += msOfTicks(change.tick - at, bpm)
      at = change.tick
      bpm = change.bpm
    }
    return ms + msOfTicks(tick - at, bpm)
  }
}

const msOfTicks = (ticks: number, bpm: number): number => (ticks / TICKS_PER_QUARTER) * (60_000 / bpm)

/** alphaTab's tempo for a score with no tempo marking. */
const DEFAULT_BPM = 120
