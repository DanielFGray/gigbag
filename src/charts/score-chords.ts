/**
 * Chords worked out from the notes of a Guitar Pro score, for a file whose
 * author named none (docs/adr/0007). Pure: it reads alphaTab's model and
 * nothing else.
 *
 * Each beat is heard as pitch classes weighted by how long they sound on every
 * pitched track, and by the lowest note sounding. Every root with every
 * quality is scored against a run of beats: its notes count for it, notes
 * outside it count against it, a chord note that never sounds costs, and the
 * lowest note on the root adds. A bar is cut where the chords on each side
 * explain it better than one chord does, by more than the cut costs: at any
 * beat in the meters of `BEAT_METERS`, at the middle of the bar in the rest.
 */
import type { model } from "@coderline/alphatab"
import { TICKS_PER_QUARTER } from "./score-bars.ts"
import { spell, type PitchClass } from "./spelling.ts"

/** A chord without a name yet: the name depends on the song's key. */
export type HeardChord = { readonly at: number; readonly root: PitchClass; readonly quality: Quality }

/** A plain major or minor triad, or a power chord (root and fifth). */
export type Quality = "" | "m" | "5"

/**
 * The chords of each bar in `played`, the bars in playing order with `at`
 * their start in ticks: one at the bar line, then one wherever in the bar the
 * chord changes. A bar where nothing sounds gets none.
 */
export function inferChords(
  score: model.Score,
  played: ReadonlyArray<{ readonly bar: model.MasterBar; readonly at: number }>,
): Array<HeardChord> {
  return played.flatMap((p) =>
    barChords(score, p.bar).map((c) => ({ at: p.at + c.at, root: c.root, quality: c.quality })),
  )
}

/**
 * The best cut of one bar into chords: each run scores its chord's fit times
 * its share of the bar's sound, less `HALF_CUT_COST` for a cut at the middle
 * of the bar and `CUT_COST` for one at any other beat. `at` is in ticks from
 * the bar line.
 */
function barChords(score: model.Score, bar: model.MasterBar): Array<HeardChord> {
  const length = bar.calculateDuration()
  const byBeat = BEAT_METERS.has(`${bar.timeSignatureNumerator}/${bar.timeSignatureDenominator}`)
  const step = byBeat ? beatTicks(bar) : length / 2
  const halfCost = byBeat ? HALF_CUT_COST : MID_BAR_ONLY_COST
  const edges = Array.from({ length: Math.ceil(length / step) }, (_, i) => i * step).concat(length)
  const notes = soundingNotes(score, bar.index)
  const whole = heard(notes, 0, length)
  if (whole.total === 0) return []
  // best[j] is the best cut of the beats before edge j.
  const best: Array<{ value: number; chords: ReadonlyArray<HeardChord> }> = [{ value: 0, chords: [] }]
  for (let j = 1; j < edges.length; j++) {
    for (let i = 0; i < j; i++) {
      const run = heard(notes, edges[i]!, edges[j]!)
      const chord = run.total > 0 ? bestChord(run) : null
      const cut = i === 0 ? 0 : edges[i] === length / 2 ? halfCost : CUT_COST
      const value = best[i]!.value + (chord ? (chord.fit * run.total) / whole.total : 0) - cut
      if (best[j] && best[j].value >= value) continue
      const before = best[i]!.chords
      const last = before.at(-1)
      // Two runs of one chord are one run, which is scored as a whole.
      if (chord && last && chord.root === last.root && chord.quality === last.quality) continue
      // The first chord heard is in a run from the bar line, silent start and all: a cut
      // before it costs and adds nothing. So it is written at the bar line.
      const chords = chord ? [...before, { at: edges[i]!, root: chord.root, quality: chord.quality }] : before
      best[j] = { value, chords }
    }
  }
  return [...best.at(-1)!.chords]
}

/** The length of a beat: compound meters (6/8, 9/8, 12/8) count dotted beats. */
export function beatTicks(bar: model.MasterBar): number {
  const written = (4 * TICKS_PER_QUARTER) / bar.timeSignatureDenominator
  const compound = bar.timeSignatureDenominator === 8 && bar.timeSignatureNumerator % 3 === 0
  return compound && bar.timeSignatureNumerator > 3 ? 3 * written : written
}

/**
 * Sevenths, sus chords and maj7 are not tried: melody notes made them win on
 * plain chords. Each quality costs a little for being less plain than a triad.
 */
const QUALITIES: ReadonlyArray<readonly [Quality, number]> = [
  ["", 0],
  ["m", 0],
  ["5", 0.02],
]

const TEMPLATES = Array.from({ length: 12 }, (_, root) =>
  QUALITIES.map(([quality, cost]) => {
    // Any spelling of the root gives the same pitch classes.
    const s = spell(["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"][root]! + quality)!
    return { root, quality, required: new Set(s.required), optional: new Set(s.optional), cost }
  }),
).flat()

/**
 * The meters where cutting at any beat agrees with the chords authors named no
 * less than cutting only at mid-bar (scripts/checkChords.ts). 3/4 and 5/4 agree
 * less, and rare meters have too few beats to tell.
 */
const BEAT_METERS: ReadonlySet<string> = new Set(["2/2", "2/4", "4/4", "8/4", "6/8", "12/8"])
/** What a chord change costs, as a share of the bar's sound, at the middle of a bar and at any other beat. */
const HALF_CUT_COST = 0.2
const CUT_COST = 0.45
/** The cost of the mid-bar cut where it is the only one. */
const MID_BAR_ONLY_COST = 0.15
/** How much the lowest note on the root counts, against the share of all notes in the chord. */
const BASS_WEIGHT = 1
/** What a chord note that never sounds costs. */
const MISSING_COST = 0.25

type Heard = { readonly weights: Float64Array; readonly bass: Float64Array; readonly total: number }

/** A beat that sounds: its ticks in the bar, and its notes' MIDI pitches. */
type Sound = { readonly from: number; readonly to: number; readonly pitches: ReadonlyArray<number> }

function soundingNotes(score: model.Score, barIndex: number): Array<Sound> {
  return pitchedBeats(score, barIndex).flatMap((beat) => {
    const pitches = beat.notes.filter((n) => !n.isDead).map((n) => n.realValueWithoutHarmonic)
    if (beat.isRest || pitches.length === 0) return []
    return [{ from: beat.playbackStart, to: beat.playbackStart + beat.playbackDuration, pitches }]
  })
}

/** Pitch-class weights sounding in ticks [from, to) of a bar. */
function heard(sounds: ReadonlyArray<Sound>, from: number, to: number): Heard {
  const weights = new Float64Array(12)
  const bass = new Float64Array(12)
  let total = 0
  for (const sound of sounds) {
    const time = Math.min(to, sound.to) - Math.max(from, sound.from)
    if (time <= 0) continue
    for (const pitch of sound.pitches) {
      weights[pitchClass(pitch)]! += time
      total += time
    }
    bass[pitchClass(Math.min(...sound.pitches))]! += time
  }
  return { weights, bass, total }
}

/** Every beat of a bar on every staff that is not drums. */
function pitchedBeats(score: model.Score, barIndex: number): Array<model.Beat> {
  return score.tracks.flatMap((track) =>
    track.staves
      .filter((staff) => !staff.isPercussion)
      .flatMap((staff) => staff.bars[barIndex]?.voices.flatMap((voice) => voice.beats) ?? []),
  )
}

/** The best-scoring chord for what was heard; `fit` is its score as a share of the sound. */
function bestChord(h: Heard): { root: PitchClass; quality: Quality; fit: number } {
  const bassTotal = h.bass.reduce((a, b) => a + b, 0) || 1
  let best = { root: 0, quality: "" as Quality, fit: -Infinity }
  for (const t of TEMPLATES) {
    let fit = 0
    for (let pc = 0; pc < 12; pc++) {
      const share = h.weights[pc]! / h.total
      if (t.required.has(pc)) fit += share
      else if (t.optional.has(pc)) fit += share / 2
      else fit -= share
    }
    for (const pc of t.required) if (h.weights[pc] === 0) fit -= MISSING_COST
    fit += BASS_WEIGHT * (h.bass[t.root]! / bassTotal) - t.cost
    if (fit > best.fit) best = { root: t.root, quality: t.quality, fit }
  }
  return best
}

function pitchClass(midi: number): PitchClass {
  return ((midi % 12) + 12) % 12
}
