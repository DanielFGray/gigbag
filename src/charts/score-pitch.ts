import { model } from "@coderline/alphatab"
import type { PitchNote } from "./pitch-notes.ts"
import type { Alignment, PlayedNote } from "./score-align.ts"
import type { ScoreOnset } from "./score-onsets.ts"

/**
 * Pitch grading for a take (docs/design/score-practice.md, "Pitch"): basic-pitch
 * transcribes the finished take, the expected pitches drop its overtone false
 * notes, and each aligned written onset gets what was heard against what was
 * written.
 */
export interface OnsetPitch {
  /** Right when every written pitch sounded and nothing else did. For a chord, `sounded` says which notes did. */
  readonly verdict: "right" | "wrong"
  /** Written pitches that sounded, low to high. */
  readonly sounded: ReadonlyArray<number>
  /** Written pitches that did not sound, low to high. */
  readonly missing: ReadonlyArray<number>
  /** Heard pitches that were not written, after overtone false notes are dropped. */
  readonly extra: ReadonlyArray<number>
  /** How far the sounded notes are from their targets, in cents (positive is sharp); null when none sounded. */
  readonly cents: number | null
  /** Peak-to-peak width of the detrended pitch contour, in cents; null for a note with no contour. */
  readonly vibratoCents: number | null
  /** For a written bend or slide, whether its target pitch was reached; null for other notes. */
  readonly targetReached: boolean | null
}

/** Overtone false notes basic-pitch reports above a low note, in semitones. */
const OVERTONE_SEMITONES: ReadonlyArray<number> = [12, 19, 24, 28]

/** How far a transcribed note may start from the played note it belongs to. */
const NOTE_WINDOW_MS = 120

/** A bend or slide target counts as reached within this many cents. */
const TARGET_TOLERANCE_CENTS = 50

/** A contour needs this many frames before its vibrato width means anything. */
const MIN_VIBRATO_FRAMES = 5

/** What a pair whose heard pitch disagrees with its written pitch costs in the alignment, in ms of offset change. */
export const PITCH_MISMATCH_COST_MS = 120

/**
 * The written pitch effects of an onset: a bend from the written pitch to a
 * higher target, or a slide into the written pitch. `from` is where the sound
 * starts, so pitches from it to the target are part of the effect.
 */
type WrittenTarget = {
  readonly pitch: number
  readonly kind: "bend" | "slide"
  readonly target: number
  readonly from: number
}

const writtenTargets = (onset: ScoreOnset): ReadonlyArray<WrittenTarget> => {
  const targets: Array<WrittenTarget> = []
  const add = (target: WrittenTarget) => {
    if (
      !targets.some(
        (t) =>
          t.pitch === target.pitch && t.kind === target.kind && t.target === target.target && t.from === target.from,
      )
    ) {
      targets.push(target)
    }
  }
  for (const beat of onset.beats) {
    for (const note of beat.notes) {
      if (note.isTieDestination || note.isDead) continue
      const pitch = note.realValueWithoutHarmonic
      if (!onset.pitches.includes(pitch)) continue
      const maxBend = note.bendPoints?.reduce((max, point) => Math.max(max, point.value), 0) ?? 0
      if (note.bendType !== model.BendType.None && maxBend > 0) {
        add({ pitch, kind: "bend", target: pitch + maxBend / 2, from: pitch })
      }
      if (note.slideOrigin !== null || note.slideInType !== model.SlideInType.None) {
        add({
          pitch,
          kind: "slide",
          target: pitch,
          from: note.slideOrigin?.realValueWithoutHarmonic ?? pitch,
        })
      }
    }
  }
  return targets
}

/** The pitches a heard note starting at this onset may have: the written pitch, or a bend/slide target. */
function acceptedByPitch(onset: ScoreOnset): Map<number, Set<number>> {
  const targets = writtenTargets(onset)
  const accepted = new Map<number, Set<number>>()
  for (const pitch of onset.pitches) {
    const set = new Set<number>([pitch])
    for (const target of targets) if (target.pitch === pitch) set.add(Math.round(target.target))
    accepted.set(pitch, set)
  }
  return accepted
}

/** Semitones from a bend's or slide's starting pitch to its target, inclusive: heard as it moves, not a wrong note. */
function transitionalPitches(onset: ScoreOnset): ReadonlySet<number> {
  const pitches = new Set<number>()
  for (const target of writtenTargets(onset)) {
    const lo = Math.min(target.from, target.target)
    const hi = Math.max(target.from, target.target)
    for (let pitch = Math.ceil(lo); pitch <= Math.floor(hi); pitch++) pitches.add(pitch)
  }
  return pitches
}

/** Drops basic-pitch's overtone false notes: heard pitches an overtone above a written pitch and not written themselves. */
export const dropOvertones = (heard: ReadonlyArray<number>, expected: ReadonlyArray<number>): ReadonlyArray<number> => {
  const written = new Set(expected)
  return heard.filter((pitch) => {
    if (written.has(pitch)) return true
    return !expected.some((base) => OVERTONE_SEMITONES.some((semitones) => base + semitones === pitch))
  })
}

/**
 * The extra cost, in ms, of pairing heard pitches with a group of written
 * onsets: 0 when no pitch was heard or they agree, and `PITCH_MISMATCH_COST_MS`
 * times the disagreeing share of the pitches when they do not. The group's
 * accepted pitches, fundamentals and targets are prepared once here by the
 * returned matcher.
 */
export function pitchMatcher(onsets: ReadonlyArray<ScoreOnset>): (heard: ReadonlyArray<number> | undefined) => number {
  const accepted = new Map<number, Set<number>>()
  const fundamentals = new Set<number>()
  for (const onset of onsets) {
    for (const [pitch, set] of acceptedByPitch(onset)) {
      accepted.set(pitch, new Set([...(accepted.get(pitch) ?? []), ...set]))
      fundamentals.add(pitch)
      for (const p of set) fundamentals.add(p)
    }
  }
  const fundamentalList = [...fundamentals]
  const allAccepted = new Set([...accepted.values()].flatMap((set) => [...set]))
  return (heard) => {
    if (heard === undefined || heard.length === 0) return 0
    const filtered = dropOvertones(heard, fundamentalList)
    if (filtered.length === 0) return 0
    const missing = [...accepted].filter(([, set]) => !filtered.some((pitch) => set.has(pitch))).length
    const extra = filtered.filter((pitch) => !allAccepted.has(pitch)).length
    if (missing === 0 && extra === 0) return 0
    return PITCH_MISMATCH_COST_MS * Math.min(1, (missing + extra) / Math.max(accepted.size + extra, 1))
  }
}

/**
 * Ties each transcribed note to the played note it starts nearest, within
 * `NOTE_WINDOW_MS`, so a chord's notes or a low note's overtones join the one
 * played note. `notes` and `playedMs` must be on the same clock. This is the
 * one owner of that assignment for both alignment and grading.
 */
function notesByPlayed(playedMs: ReadonlyArray<number>, notes: ReadonlyArray<PitchNote>): Array<Array<PitchNote>> {
  const attached: Array<Array<PitchNote>> = playedMs.map(() => [])
  for (const note of notes) {
    let best = -1
    let distance = NOTE_WINDOW_MS
    for (let i = 0; i < playedMs.length; i++) {
      const d = Math.abs(note.atMs - playedMs[i]!)
      if (d <= distance) {
        distance = d
        best = i
      }
    }
    if (best >= 0) attached[best]!.push(note)
  }
  return attached
}

/** Attaches the pitches heard at each played note, for `alignTake`'s pitch evidence. */
export function attachPitches(
  playedMs: ReadonlyArray<number>,
  notes: ReadonlyArray<PitchNote>,
): ReadonlyArray<PlayedNote> {
  const attached = notesByPlayed(playedMs, notes)
  return playedMs.map((atMs, i) => {
    const pitches = new Set(attached[i]!.map((note) => note.pitch))
    return pitches.size === 0 ? { atMs } : { atMs, pitches: [...pitches].sort((a, b) => a - b) }
  })
}

/**
 * Grades each aligned onset of a take from its transcribed notes. `notes` are
 * on the same clock as the alignment's `playedMs` (after latency). Onsets that
 * share a played note (a grace note and its beat) are heard together, so a
 * pitch written in one is not an extra note for another. Unplayed onsets grade
 * null.
 */
export function gradePitch(
  alignment: Pick<Alignment, "onsets" | "extra">,
  notes: ReadonlyArray<PitchNote>,
): ReadonlyArray<OnsetPitch | null> {
  const onsets = alignment.onsets
  const groups = Map.groupBy(
    onsets.filter((onset) => onset.playedMs !== null),
    (onset) => onset.playedMs!,
  )
  // The extra attacks take their own notes, so none counts against the onset beside it.
  const playedMs = [...new Set([...groups.keys(), ...alignment.extra])]
  const byPlayed = notesByPlayed(playedMs, notes)
  const attached = new Map(playedMs.map((atMs, i) => [atMs, byPlayed[i]!]))
  const taken = new Set(byPlayed.flat())

  return onsets.map((onset) => {
    if (onset.playedMs === null) return null
    const group = groups.get(onset.playedMs)!.map((member) => member.written)
    const targets = writtenTargets(onset.written)
    const accepted = acceptedByPitch(onset.written)
    let heard = attached.get(onset.playedMs)!
    if (heard.length === 0) {
      // A legato destination or a long slide may have no note starting at the onset: use a note still sounding through it.
      const endMs = onset.playedMs + Math.max(60, onset.written.durationMs)
      heard = notes.filter(
        (note) =>
          note.atMs <= onset.playedMs! + NOTE_WINDOW_MS &&
          note.atMs + note.durationMs >= onset.playedMs! - 20 &&
          note.atMs + note.durationMs >= onset.playedMs! + Math.min(40, endMs - onset.playedMs!) &&
          matchesAny(note, accepted),
      )
    }
    // A slide or bend may be transcribed as a second note at its target, well after the onset.
    if (targets.length > 0) {
      const reachable = new Set(targets.map((t) => Math.round(t.target)))
      const settled = notes.filter(
        (note) =>
          reachable.has(note.pitch) &&
          !taken.has(note) &&
          note.atMs > onset.playedMs! + NOTE_WINDOW_MS &&
          note.atMs <= onset.playedMs! + onset.written.durationMs,
      )
      heard = [...heard, ...settled]
    }
    const groupAccepted = new Set(
      group.flatMap((written) => [...acceptedByPitch(written).values()].flatMap((set) => [...set])),
    )
    const heardPitches = dropOvertones(
      heard.map((note) => note.pitch),
      [...groupAccepted],
    )
    const filteredHeard = heard.filter((note) => heardPitches.includes(note.pitch))
    const transitional = new Set(group.flatMap((written) => [...transitionalPitches(written)]))
    const sounded: Array<number> = []
    const missing: Array<number> = []
    const cents: Array<number> = []
    const widths: Array<number> = []
    for (const [pitch, set] of accepted) {
      const matched = filteredHeard.filter((note) => set.has(note.pitch))
      if (matched.length > 0) {
        sounded.push(pitch)
        const target = targets.find((t) => t.pitch === pitch)?.target ?? pitch
        const best = matched.reduce((a, b) =>
          Math.abs(b.pitch * 100 + median(b.contourCents) - target * 100) <
          Math.abs(a.pitch * 100 + median(a.contourCents) - target * 100)
            ? b
            : a,
        )
        cents.push(best.pitch * 100 + median(best.contourCents) - target * 100)
        const width = vibratoWidth(best.contourCents)
        if (width !== null) widths.push(width)
      } else missing.push(pitch)
    }
    const extra = [...new Set(filteredHeard.map((note) => note.pitch))].filter(
      (pitch) => !groupAccepted.has(pitch) && !transitional.has(pitch),
    )
    const verdict = missing.length === 0 && extra.length === 0 ? "right" : "wrong"
    let targetReached: boolean | null = null
    if (targets.length > 0) {
      targetReached = targets.every((target) => heardAnyPitchNear(filteredHeard, target.target, TARGET_TOLERANCE_CENTS))
    }
    return {
      verdict,
      sounded: sounded.sort((a, b) => a - b),
      missing: missing.sort((a, b) => a - b),
      extra: extra.sort((a, b) => a - b),
      cents: cents.length === 0 ? null : median(cents),
      vibratoCents: widths.length === 0 ? null : median(widths),
      targetReached,
    }
  })
}

const matchesAny = (note: PitchNote, accepted: Map<number, Set<number>>): boolean =>
  [...accepted.values()].some((set) => set.has(note.pitch))

/** Whether any contour frame of the heard notes reaches within `toleranceCents` of `target` (a MIDI number). */
function heardAnyPitchNear(notes: ReadonlyArray<PitchNote>, target: number, toleranceCents: number): boolean {
  for (const note of notes) {
    if (note.contourCents.length === 0) {
      if (Math.abs(note.pitch - target) * 100 <= toleranceCents) return true
      continue
    }
    for (const cents of note.contourCents) {
      if (Math.abs(note.pitch * 100 + cents - target * 100) <= toleranceCents) return true
    }
  }
  return false
}

/** Peak-to-peak width in cents of a contour after its straight-line trend is removed. */
function vibratoWidth(contour: ReadonlyArray<number>): number | null {
  // The first and last frames of a note carry its attack and release transients, not vibrato.
  const skipStart = Math.min(3, Math.floor(contour.length * 0.15))
  const skipEnd = Math.min(2, Math.floor(contour.length * 0.1))
  const values = contour.slice(skipStart, contour.length - skipEnd)
  const n = values.length
  if (n < MIN_VIBRATO_FRAMES) return null
  const meanX = (n - 1) / 2
  let meanY = 0
  for (const y of values) meanY += y
  meanY /= n
  let covariance = 0
  let variance = 0
  for (let x = 0; x < n; x++) {
    covariance += (x - meanX) * (values[x]! - meanY)
    variance += (x - meanX) ** 2
  }
  const slope = variance === 0 ? 0 : covariance / variance
  const intercept = meanY - slope * meanX
  let min = Infinity
  let max = -Infinity
  for (let x = 0; x < n; x++) {
    const residual = values[x]! - (intercept + slope * x)
    if (residual < min) min = residual
    if (residual > max) max = residual
  }
  return max - min
}

function median(values: ReadonlyArray<number>): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}
