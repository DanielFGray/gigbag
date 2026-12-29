import { Schema } from "effect"
import { noteFramesToTime, outputToNotesPoly } from "@spotify/basic-pitch"

/**
 * One note basic-pitch heard, with the part of the take it sounds in and its
 * pitch contour (docs/design/score-practice.md, "Pitch"). Times count from
 * the start of the audio, in ms, on the take's clock after `transcribeTake`
 * maps them. `pitch` is the nearest MIDI note; `contourCents` is the pitch
 * deviation from `pitch` in cents, one value per analysis frame, or empty when
 * the model gave no contour there.
 */
export const PitchNote = Schema.Struct({
  atMs: Schema.Finite,
  durationMs: Schema.Finite,
  pitch: Schema.Finite,
  amplitude: Schema.Finite,
  contourCents: Schema.Array(Schema.Finite),
})
export type PitchNote = typeof PitchNote.Type

/** The defaults of basic-pitch's Python release: how sure the model must be of a note, and the shortest note it keeps. */
const ONSET_THRESHOLD = 0.5
const FRAME_THRESHOLD = 0.3
const MIN_NOTE_FRAMES = 11

/** basic-pitch's contour grid is three bins per semitone from A0 (MIDI 21). */
const BINS_PER_SEMITONE = 3
const MIDI_OFFSET = 21
const CONTOUR_BINS = 88 * BINS_PER_SEMITONE

/**
 * The model reads a tone in equal temperament one contour bin (a third of a
 * semitone) above its MIDI pitch. The offset is constant across the
 * register: exact 220 Hz and 440 Hz tones both peak one bin above their
 * notes, so it is removed here and every cent reading is against equal
 * temperament.
 */
const CONTOUR_BIAS_BINS = 1
const GATHER_HALF_BINS = 25
const GATHER_STD_BINS = 5

/** The sample rate basic-pitch's model takes. */
export const PITCH_SAMPLE_RATE = 22050

/**
 * Resamples mono audio to the model's 22.05 kHz with a windowed-sinc low pass,
 * so a 44.1 or 48 kHz take does not alias high partials into false notes.
 */
export function resampleForPitch(samples: Float32Array, sampleRate: number): Float32Array {
  if (sampleRate === PITCH_SAMPLE_RATE) return samples
  const ratio = sampleRate / PITCH_SAMPLE_RATE
  const length = Math.max(1, Math.round(samples.length / ratio))
  const out = new Float32Array(length)
  const cutoff = Math.min(1, PITCH_SAMPLE_RATE / sampleRate) * 0.95
  const halfTaps = 8
  const taps = halfTaps * 2
  for (let i = 0; i < length; i++) {
    const centre = i * ratio
    const first = Math.ceil(centre - halfTaps)
    let sum = 0
    let weight = 0
    for (let j = first; j < first + taps; j++) {
      if (j < 0 || j >= samples.length) continue
      const distance = j - centre
      const x = distance / halfTaps
      if (Math.abs(x) > 1) continue
      const window = 0.42 + 0.5 * Math.cos(Math.PI * x) + 0.08 * Math.cos(2 * Math.PI * x)
      const sinc = distance === 0 ? 1 : Math.sin(Math.PI * cutoff * distance) / (Math.PI * cutoff * distance)
      const w = cutoff * sinc * window
      sum += samples[j]! * w
      weight += w
    }
    out[i] = weight === 0 ? 0 : sum / weight
  }
  return out
}

/** The part of basic-pitch the take pipeline calls: its model evaluation. */
export interface PitchEvaluator {
  evaluateModel(
    audio: Float32Array,
    onComplete: (frames: number[][], onsets: number[][], contours: number[][]) => void,
    onProgress: (fraction: number) => void,
  ): Promise<void>
}

/**
 * The one owner of turning a take's samples into transcribed notes: resample
 * to the model's rate, run the model, gather its output rows, and read them
 * as notes. The worker and the model tests both call this.
 */
export async function transcribePitch(
  evaluator: PitchEvaluator,
  samples: Float32Array,
  sampleRate: number,
  onProgress?: (fraction: number) => void,
): Promise<ReadonlyArray<PitchNote>> {
  const frames: Array<number[]> = []
  const onsets: Array<number[]> = []
  const contours: Array<number[]> = []
  await evaluator.evaluateModel(
    resampleForPitch(samples, sampleRate),
    (frameChunk, onsetChunk, contourChunk) => {
      for (const row of frameChunk) frames.push(row)
      for (const row of onsetChunk) onsets.push(row)
      for (const row of contourChunk) contours.push(row)
    },
    (value) => onProgress?.(value),
  )
  return pitchNotesOf(frames, onsets, contours)
}

/**
 * Turns basic-pitch's model output into notes. `frames`, `onsets` and
 * `contours` are the rows the model returns (frames per analysis step); the
 * notes are in time order with their contours read from `contours`.
 */
export function pitchNotesOf(
  frames: ReadonlyArray<ReadonlyArray<number>>,
  onsets: ReadonlyArray<ReadonlyArray<number>>,
  contours: ReadonlyArray<ReadonlyArray<number>>,
): ReadonlyArray<PitchNote> {
  const raw = outputToNotesPoly(
    frames as number[][],
    onsets as number[][],
    ONSET_THRESHOLD,
    FRAME_THRESHOLD,
    MIN_NOTE_FRAMES,
  )
  const timed = noteFramesToTime(raw)
  return timed
    .map((note, i) => {
      const startFrame = raw[i]!.startFrame
      const durationFrames = raw[i]!.durationFrames
      return {
        atMs: note.startTimeSeconds * 1000,
        durationMs: note.durationSeconds * 1000,
        pitch: note.pitchMidi,
        amplitude: note.amplitude,
        contourCents: contourOf(contours, startFrame, durationFrames, note.pitchMidi),
      }
    })
    .sort((a, b) => a.atMs - b.atMs || a.pitch - b.pitch)
}

/** The pitch deviation from `pitch` in cents over a note's frames, reading each frame's contour peak between bins. */
function contourOf(
  contours: ReadonlyArray<ReadonlyArray<number>>,
  startFrame: number,
  durationFrames: number,
  pitch: number,
): Array<number> {
  const nominal = (pitch - MIDI_OFFSET) * BINS_PER_SEMITONE
  const cents: Array<number> = []
  for (let frame = startFrame; frame < startFrame + durationFrames; frame++) {
    const row = contours[frame]
    if (row === undefined) continue
    const value = contourPeak(row, nominal)
    if (value !== null) cents.push(value)
  }
  return cents
}

/** The contour row's peak near `nominalBin`, in cents relative to the note's pitch, or null in silence. */
function contourPeak(row: ReadonlyArray<number>, nominalBin: number): number | null {
  const from = Math.max(0, nominalBin - GATHER_HALF_BINS)
  const to = Math.min(CONTOUR_BINS - 1, nominalBin + GATHER_HALF_BINS)
  let peak = -1
  let highest = 0
  for (let bin = from; bin <= to; bin++) {
    const distance = bin - nominalBin
    const weighted = (row[bin] ?? 0) * Math.exp(-(distance * distance) / (2 * GATHER_STD_BINS * GATHER_STD_BINS))
    if (weighted > highest) {
      highest = weighted
      peak = bin
    }
  }
  if (peak < 0) return null
  const at = (bin: number) =>
    (row[Math.min(CONTOUR_BINS - 1, Math.max(0, bin))] ?? 0) *
    Math.exp(-((bin - nominalBin) ** 2) / (2 * GATHER_STD_BINS * GATHER_STD_BINS))
  const before = at(peak - 1)
  const middle = at(peak)
  const after = at(peak + 1)
  const curvature = before - 2 * middle + after
  const fraction = curvature === 0 ? 0 : Math.max(-0.5, Math.min(0.5, (0.5 * (before - after)) / curvature))
  const offsetBins = peak + fraction - nominalBin - CONTOUR_BIAS_BINS
  return (offsetBins / BINS_PER_SEMITONE) * 100
}
