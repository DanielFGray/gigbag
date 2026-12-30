import { model } from "@coderline/alphatab"
import { MERGE_SECONDS } from "../click/listener.ts"
import type { PitchNote } from "./pitch-notes.ts"
import type { Alignment, PlayedNote } from "./score-align.ts"
import { attackGroups, type ScoreOnset } from "./score-onsets.ts"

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
  /**
   * For a written bend or slide, whether its target pitch was reached; null for
   * other notes. A legato slide is reported by the onset it starts from, and a
   * chain of them only when every note of it was reached.
   */
  readonly targetReached: boolean | null
}

/** Overtone false notes basic-pitch reports above a low note, in semitones: the 2nd to the 8th harmonic. */
export const OVERTONE_SEMITONES: ReadonlyArray<number> = [12, 19, 24, 28, 31, 34, 36]

/** How far a transcribed note may start from the played note it belongs to. */
const NOTE_WINDOW_MS = 120

/** A bend or slide target counts as reached within this many cents. */
const TARGET_TOLERANCE_CENTS = 50

/** A contour needs this many frames before its vibrato width means anything. */
const MIN_VIBRATO_FRAMES = 5

/**
 * How far below or above its written pitch a slide in from nowhere may start,
 * in semitones: about one hand position. A pitch in that range is the slide
 * moving, not a wrong note.
 */
const SLIDE_IN_SEMITONES = 5

/** A note that still sounds this long after an onset sounds through it, rather than ends at it. */
export const SOUNDS_THROUGH_MS = 40

/** Attacks closer together than this are one played note, so a note this far before an attack is not that attack. */
const SAME_ATTACK_MS = MERGE_SECONDS * 1000

/** What a pair whose heard pitch disagrees with its written pitch costs in the alignment, in ms of offset change. */
export const PITCH_MISMATCH_COST_MS = 120

/** A written movement of pitch inside one sounding note: a bend, a slide, or a slide in. */
type Glide = {
  /** The pitch of the onset that moves. */
  readonly pitch: number
  readonly from: number
  readonly target: number
  /**
   * Whether the target heard alone also shows that `pitch` was played: a bend
   * may be transcribed at its target only, and a grace note is too short to be
   * transcribed before the note it slides to.
   */
  readonly standsIn: boolean
}

/**
 * The glides of an onset, in the order they are played. A legato slide's
 * destination and a tied note start no onset of their own, so the glides that
 * lead to them or are written on them belong to the onset they sound from.
 */
function glidesOf(onset: ScoreOnset): ReadonlyArray<Glide> {
  const glides: Array<Glide> = []
  for (const note of onset.beats.flatMap((beat) => beat.notes)) {
    const pitch = note.realValueWithoutHarmonic
    if (note.isTieDestination || note.isDead || !onset.pitches.includes(pitch)) continue
    if (note.slideOrigin !== null) {
      glides.push({ pitch, from: note.slideOrigin.realValueWithoutHarmonic, target: pitch, standsIn: true })
    }
    if (note.slideInType !== model.SlideInType.None) {
      const side = note.slideInType === model.SlideInType.IntoFromBelow ? -1 : 1
      glides.push({ pitch, from: pitch + side * SLIDE_IN_SEMITONES, target: pitch, standsIn: true })
    }
    const isGrace = note.beat.graceType !== model.GraceType.None
    let from = pitch
    for (let part: model.Note | null = note; part !== null; part = nextPart(part)) {
      // What plays past the run's end asks for a pitch the click stops before
      // it is due. A jump can sound the same written chain again inside the
      // run, so the onset carries when each beat plays before the run ends,
      // and the instance at or after the onset's own tick is its pass.
      if (part !== note && !onset.due.get(part.beat)?.some((tick) => tick >= onset.tick)) break
      const at = part.realValueWithoutHarmonic
      if (continuesSlide(part) && !part.isTieDestination) glides.push({ pitch, from, target: at, standsIn: isGrace })
      const maxBend = part.bendPoints?.reduce((max, point) => Math.max(max, point.value), 0) ?? 0
      if (part.bendType !== model.BendType.None && maxBend > 0) {
        glides.push({ pitch, from: at, target: at + maxBend / 2, standsIn: isGrace || at === pitch })
      }
      from = at
    }
  }
  return glides
}

/** Whether a note is the destination of a legato slide, which sounds on from the slide's first note. */
const continuesSlide = (note: model.Note) => note.slideOrigin?.slideOutType === model.SlideOutType.Legato

/** The written note that a sounding note goes on as, by a legato slide or a tie. */
const nextPart = (note: model.Note) =>
  note.slideOutType === model.SlideOutType.Legato ? note.slideTarget : note.tieDestination

/** Every pitch a glide starts at, passes or reaches, as the nearest notes a transcription may name. */
function pitchesOf({ from, target }: Glide): ReadonlyArray<number> {
  const low = Math.floor(Math.min(from, target))
  const high = Math.ceil(Math.max(from, target))
  return Array.from({ length: high - low + 1 }, (_, i) => low + i)
}

/** What onsets heard as one attack may sound like. */
type Expected = {
  readonly written: ReadonlySet<number>
  readonly moving: ReadonlySet<number>
  /** Heard pitch to the one written pitch it can establish. */
  readonly accepted: ReadonlyMap<number, number>
  /** Heard pitch to the path it belongs to, including intermediate pitches. */
  readonly owner: ReadonlyMap<number, number>
}

function expectedOf(onsets: ReadonlyArray<ScoreOnset>): Expected {
  const written = new Set(onsets.flatMap((onset) => onset.pitches))
  const glides = onsets.flatMap(glidesOf)
  // A stationary chord tone owns its pitch before a bend can claim it as a substitute.
  const accepted = new Map([...written].map((pitch) => [pitch, pitch] as const))
  for (const glide of glides) {
    const target = Math.round(glide.target)
    if (glide.standsIn && !accepted.has(target)) accepted.set(target, glide.pitch)
  }
  const owner = new Map(accepted)
  const moving = new Set<number>()
  for (const glide of glides) {
    for (const pitch of pitchesOf(glide)) {
      moving.add(pitch)
      if (!owner.has(pitch)) owner.set(pitch, glide.pitch)
    }
  }
  return { written, accepted, owner, moving }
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
 * times the disagreeing share of the pitches when they do not. What the group
 * may sound like is prepared once here for the returned matcher.
 */
export function pitchMatcher(onsets: ReadonlyArray<ScoreOnset>): (heard: ReadonlyArray<number> | undefined) => number {
  const { written, accepted, owner } = expectedOf(onsets)
  const fundamentals = [...accepted.keys()]
  const required = [...written]
  return (heard) => {
    if (heard === undefined || heard.length === 0) return 0
    const filtered = dropOvertones(heard, fundamentals)
    const sounded = new Set(filtered.map((pitch) => accepted.get(pitch)))
    const missing = required.filter((pitch) => !sounded.has(pitch)).length
    const extra = filtered.filter((pitch) => !owner.has(pitch)).length
    if (missing === 0 && extra === 0) return 0
    return PITCH_MISMATCH_COST_MS * Math.min(1, (missing + extra) / Math.max(written.size + extra, 1))
  }
}

/**
 * Ties each transcribed note to the played note it starts nearest, within
 * `NOTE_WINDOW_MS`, so a chord's notes or a low note's overtones join the one
 * played note. `notes` and `playedMs` must be on the same clock. This is the
 * one owner of that assignment for alignment, grading and `onsetPitches`.
 */
export function notesByPlayed(
  playedMs: ReadonlyArray<number>,
  notes: ReadonlyArray<PitchNote>,
): Array<Array<PitchNote>> {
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

/** A moment notes are heard at: a group of onsets, played or due as a legato group no attack was heard for, or an extra attack. */
type Attack = {
  readonly atMs: number
  /** Empty for an extra attack. */
  readonly onsets: ReadonlyArray<ScoreOnset>
  readonly expected: Expected
}

/**
 * Grades each aligned onset of a take from its transcribed notes. `notes` are
 * on the same clock as the alignment's `playedMs` (after latency). Onsets that
 * share a played note (a grace note and its beat) are heard together, so a
 * pitch written in one is not an extra note for another.
 *
 * A legato onset that was "not heard" made no attack for the listener, but
 * basic-pitch may still hear its pitch: it is graded from the notes around
 * where it was due on the student's own pulse. When none is found there it
 * grades null, as silence does not show a wrong pitch. A missed onset grades
 * null.
 */
export function gradePitch(
  alignment: Pick<Alignment, "onsets" | "extra">,
  notes: ReadonlyArray<PitchNote>,
): ReadonlyArray<OnsetPitch | null> {
  const aligned = new Map(alignment.onsets.map((onset) => [onset.written, onset]))
  const due: Array<Attack> = []
  const played: Array<Attack> = []
  const attackOf = new Map<ScoreOnset, Attack>()
  for (const onsets of attackGroups(alignment.onsets.map((onset) => onset.written))) {
    const first = onsets.map((written) => aligned.get(written)!).find((onset) => onset.status !== "missed")
    if (first === undefined) continue
    const atMs = first.playedMs ?? first.written.atMs + first.driftMs
    const attack = { atMs, onsets, expected: expectedOf(onsets) }
    ;(first.playedMs === null ? due : played).push(attack)
    for (const written of onsets) attackOf.set(written, attack)
  }
  // The extra attacks take their own notes, so none counts against the onset beside it.
  const extras = alignment.extra.map((atMs): Attack => ({ atMs, onsets: [], expected: expectedOf([]) }))
  const attacks = [...due, ...played, ...extras]
  const attached = new Map(
    notesByPlayed(
      attacks.map((attack) => attack.atMs),
      notes,
    ).map((own, i) => [attacks[i]!, own]),
  )
  const glided = notesOfGlides(attached, notes)
  const inGlide = new Set([...glided.values()].flat())

  return alignment.onsets.map(({ written, status }) => {
    if (status === "missed") return null
    const attack = attackOf.get(written)!
    const { accepted, owner } = attack.expected
    const own = attached.get(attack)!
    const ofGlide = glided.get(attack) ?? []
    // The overtones of a glide's note are heard at the attack beside it too.
    const fundamentals = [...accepted.keys(), ...own.filter((note) => inGlide.has(note)).map((note) => note.pitch)]
    let atAttack = own.filter((note) => !inGlide.has(note))
    if (atAttack.length === 0) {
      // A legato destination may have no note starting at the onset: use a note still sounding through it.
      atAttack = notes.filter(
        (note) =>
          note.atMs <= attack.atMs + NOTE_WINDOW_MS &&
          note.atMs + note.durationMs >= attack.atMs + SOUNDS_THROUGH_MS &&
          accepted.has(note.pitch),
      )
    }
    const kept = new Set(
      dropOvertones(
        atAttack.map((note) => note.pitch),
        fundamentals,
      ),
    )
    const heard = [...new Set([...atAttack.filter((note) => kept.has(note.pitch)), ...ofGlide])]
    if (heard.length === 0 && status === "not heard") return null

    const glides = glidesOf(written)
    const sounded: Array<number> = []
    const missing: Array<number> = []
    const cents: Array<number> = []
    const widths: Array<number> = []
    let reached = true
    for (const pitch of new Set(written.pitches)) {
      const path = glides.filter((glide) => glide.pitch === pitch)
      const evidence = heard.filter((note) => owner.get(note.pitch) === pitch)
      const reading = readPath(pitch, path, evidence)
      if (!reading.reached) reached = false
      if (!evidence.some((note) => accepted.get(note.pitch) === pitch)) {
        missing.push(pitch)
        continue
      }
      sounded.push(pitch)
      cents.push(reading.cents)
      const width = vibratoWidth(reading.contour)
      if (width !== null) widths.push(width)
    }
    const extra = [...new Set(heard.map((note) => note.pitch))].filter((pitch) => !owner.has(pitch))
    return {
      verdict: missing.length === 0 && extra.length === 0 ? "right" : "wrong",
      sounded: sounded.sort((a, b) => a - b),
      missing: missing.sort((a, b) => a - b),
      extra: extra.sort((a, b) => a - b),
      cents: cents.length === 0 ? null : median(cents),
      vibratoCents: widths.length === 0 ? null : median(widths),
      targetReached: glides.length === 0 ? null : reached,
    }
  })
}

/**
 * The notes that belong to each attack's glides though they start after it: a
 * slide or bend may be transcribed as a second note once it settles. Such a
 * note starts while the glide's onset is written to sound, at a pitch the
 * glide passes. One tied to a later written attack goes to the glide only when
 * that attack does not write its pitch, and either the note starts clearly
 * before the attack or the glide is written to sound on past it.
 */
function notesOfGlides(
  attached: ReadonlyMap<Attack, ReadonlyArray<PitchNote>>,
  notes: ReadonlyArray<PitchNote>,
): ReadonlyMap<Attack, ReadonlyArray<PitchNote>> {
  const ownerOf = new Map([...attached].flatMap(([attack, own]) => own.map((note) => [note, attack] as const)))
  const glided = new Map<Attack, ReadonlyArray<PitchNote>>()
  for (const attack of attached.keys()) {
    const { onsets } = attack
    const { moving } = attack.expected
    if (moving.size === 0) continue
    const soundsMs = Math.max(...onsets.map((onset) => onset.durationMs))
    const writtenEndMs = onsets[0]!.atMs + soundsMs
    const belongs = (note: PitchNote) => {
      const owner = ownerOf.get(note)
      if (owner === undefined || owner.onsets.length === 0) return true
      if (owner === attack || owner.expected.accepted.has(note.pitch)) return false
      return note.atMs < owner.atMs - SAME_ATTACK_MS || owner.onsets[0]!.atMs < writtenEndMs - SAME_ATTACK_MS
    }
    glided.set(
      attack,
      notes.filter(
        (note) =>
          moving.has(note.pitch) && note.atMs > attack.atMs && note.atMs <= attack.atMs + soundsMs && belongs(note),
      ),
    )
  }
  return glided
}

/** Follow one string through split notes and contour frames. Once a landing
 * is heard, only later samples can establish the next one or its tuning. */
function readPath(pitch: number, path: ReadonlyArray<Glide>, notes: Array<PitchNote>) {
  const target = path.at(-1)?.target ?? pitch
  let next = 0
  let cents = 0
  let contour: ReadonlyArray<number> = []
  for (const note of notes.sort((a, b) => a.atMs - b.atMs)) {
    contour = note.contourCents
    let start = 0
    const offset = (note.pitch - target) * 100
    for (let i = 0; next < path.length && i < Math.max(1, contour.length); i++) {
      const actual = note.pitch * 100 + (contour[i] ?? 0)
      if (Math.abs(actual - path[next]!.target * 100) <= TARGET_TOLERANCE_CENTS) {
        start = i
        next++
      }
    }
    cents = offset + median(contour.slice(start))
    if (next === path.length) break
  }
  return { reached: next === path.length, cents, contour }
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
