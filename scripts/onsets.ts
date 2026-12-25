/** What the onset scripts share: feeding audio to the listener, and matching what it heard to what was played. */
import { Listener } from "../src/click/listener.ts"
import type { Placement } from "../src/click/placement.ts"
import { noise } from "../src/click/synth.ts"

/** Noise before the audio, as a mic is open before the first note. */
export const LEAD_SECONDS = 1.5
const BLOCK = 128

/**
 * Feeds LEAD_SECONDS of noise at `level`, the audio, and 1 s more to a
 * Listener in 128-frame blocks, as the audio thread sends them. Frames in what
 * it returns count from the start of that noise.
 */
export function listen(audio: Float32Array, sampleRate: number, level: number): Array<Placement> {
  const lead = LEAD_SECONDS * sampleRate
  const signal = noise(lead + audio.length + sampleRate, level, 1)
  audio.forEach((x, i) => (signal[lead + i]! += x))
  const listener = new Listener(sampleRate)
  const heard: Array<Placement> = []
  for (let i = 0; i + BLOCK <= signal.length; i += BLOCK) heard.push(...listener.push(signal.subarray(i, i + BLOCK), i))
  return heard
}

/**
 * Pairs played note starts with detected ones, one to one. All are in seconds
 * and in order. Each note takes the nearest unused onset within `window` of
 * the note plus `offset`, the median distance from a note to its nearest
 * onset. Undefined when that median is itself outside the window, as then
 * nothing can be matched.
 */
export function matchOnsets(notes: ReadonlyArray<number>, onsets: ReadonlyArray<number>, window: number) {
  const offset = median(
    notes.map((note) =>
      onsets.reduce((best, onset) => (Math.abs(onset - note) < Math.abs(best) ? onset - note : best), Infinity),
    ),
  )
  if (!(Math.abs(offset) < window)) return undefined
  const used = new Set<number>()
  /** The onset matched to each note, or undefined for a missed one. */
  const matched = notes.map((note) => {
    let best = -1
    onsets.forEach((onset, i) => {
      const distance = Math.abs(onset - offset - note)
      if (!used.has(i) && distance < window && (best < 0 || distance < Math.abs(onsets[best]! - offset - note)))
        best = i
    })
    if (best < 0) return undefined
    used.add(best)
    return onsets[best]!
  })
  return {
    offset,
    matched,
    missed: notes.filter((_, n) => matched[n] === undefined),
    extra: onsets.filter((_, i) => !used.has(i)).map((onset) => onset - offset),
  }
}

export function median(values: ReadonlyArray<number>): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[sorted.length >> 1]!
}
