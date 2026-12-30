import { expect, it } from "bun:test"
import { Listener } from "./listener.ts"
import { bassNote, drum, keyNote, mix, noise, pluck, SAMPLE_RATE } from "./synth.ts"
import type { Placement } from "./placement.ts"

const placed = (notes: ReadonlyArray<Placement>) =>
  notes.flatMap((note) => (note.frame === undefined ? [] : [note.frame]))

it("hears the same notes whatever the size of the mic blocks", () => {
  const signal = noise(SAMPLE_RATE * 3, 0.001, 3)
  for (let i = 0; i < 8; i++)
    mix(signal, i % 2 === 0 ? drum(SAMPLE_RATE, i + 1) : pluck(SAMPLE_RATE, 110 * (i + 1), i + 1), 9000 + i * 15000)
  const inBlocks = (size: number) => {
    const listener = new Listener(SAMPLE_RATE)
    const onsets: Array<number> = []
    for (let i = 0; i < signal.length; i += size)
      onsets.push(...placed(listener.push(signal.subarray(i, i + size), 500 + i)))
    return onsets
  }
  const reference = inBlocks(128)
  expect(reference).toHaveLength(8)
  expect(inBlocks(1000)).toEqual(reference)
  expect(inBlocks(signal.length)).toEqual(reference)
})

it("hears low, slow bass notes the same at any input level", () => {
  const pitches = [41.2, 55, 73.4, 98, 41.2, 55, 73.4, 98]
  const signal = noise(SAMPLE_RATE * 6, 0.001, 5)
  pitches.forEach((pitchHz, i) => mix(signal, bassNote(SAMPLE_RATE, pitchHz), Math.round((1 + i * 0.6) * SAMPLE_RATE)))
  const loudest = signal.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0)
  // A mic gain scales the notes and the room noise together.
  const atPeak = (dB: number) => {
    const listener = new Listener(SAMPLE_RATE)
    const scaled = signal.map((x) => (x * 10 ** (dB / 20)) / loudest)
    const onsets: Array<number> = []
    for (let i = 0; i < scaled.length; i += 128) onsets.push(...placed(listener.push(scaled.subarray(i, i + 128), i)))
    return onsets
  }
  const reference = atPeak(-13)
  expect(reference).toHaveLength(pitches.length)
  for (const dB of [-33, -43]) {
    const onsets = atPeak(dB)
    expect(onsets).toHaveLength(pitches.length)
    onsets.forEach((onset, i) => expect(Math.abs(onset - reference[i]!)).toBeLessThan(SAMPLE_RATE / 1000))
  }
})

// Room noise, and digital silence, which an input with a gate sends between notes.
it.each([0.001, 0])("hears a chord rolled over 60 ms as one note, from its first string (noise %p)", (level) => {
  // Six notes of a guitar chord, low to high, each 12 ms after the last, as a strum plays them.
  // A sharp attack on each note gives each its own rise, and the last string's is the loudest.
  const strings = [82.4, 110, 146.8, 196, 246.9, 329.6]
  const firstStrings = [0, 1, 2, 3].map((s) => Math.round((0.5 + 0.8 * s) * SAMPLE_RATE))
  const signal = noise(SAMPLE_RATE * 4, level, 9)
  firstStrings.forEach((first, s) =>
    strings.forEach((pitchHz, i) =>
      mix(signal, keyNote(SAMPLE_RATE, pitchHz, 10 * s + i + 1), first + Math.round(0.012 * i * SAMPLE_RATE)),
    ),
  )
  const listener = new Listener(SAMPLE_RATE)
  const onsets: Array<number> = []
  for (let i = 0; i < signal.length; i += 128) onsets.push(...placed(listener.push(signal.subarray(i, i + 128), i)))
  expect(onsets).toHaveLength(firstStrings.length)
  onsets.forEach((onset, s) => expect(Math.abs(onset - firstStrings[s]!)).toBeLessThan(SAMPLE_RATE / 1000))
})

const heard = (signal: Float32Array): Array<number> => {
  const listener = new Listener(SAMPLE_RATE)
  const onsets: Array<number> = []
  for (let i = 0; i < signal.length; i += 128) onsets.push(...placed(listener.push(signal.subarray(i, i + 128), i)))
  return onsets
}

/** How far, in ms, the onset nearest each start lies from it. */
const errorsMs = (onsets: ReadonlyArray<number>, starts: ReadonlyArray<number>) =>
  starts.map((start) => Math.min(...onsets.map((onset) => (Math.abs(onset - start) / SAMPLE_RATE) * 1000)))

// The attack's power ripples once a cycle while it rises, and a cycle of these notes is as long as the attack.
it.each([0.001, 0])("places a slowly swelling low note at its start, not on a later cycle (noise %p)", (level) => {
  const pitches = [55, 61.7, 73.4, 110]
  const signal = noise(SAMPLE_RATE * 5, level, 5)
  const starts = pitches.map((_, i) => Math.round((1 + i * 0.7) * SAMPLE_RATE) + i * 97)
  pitches.forEach((pitchHz, i) => mix(signal, bassNote(SAMPLE_RATE, pitchHz), starts[i]!))
  errorsMs(heard(signal), starts).forEach((error) => expect(error).toBeLessThan(2))
})

// Struck again, a note is no louder than it was a moment before and brings no new partials.
it("places a note struck again after a short dip where it is struck", () => {
  const ramp = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)))
  const starts = Array.from({ length: 8 }, (_, i) => Math.round((0.5 + 0.6 * i) * SAMPLE_RATE) + i * 137)
  const signal = noise(SAMPLE_RATE * 6, 0.001, 7)
  const low = 10 ** (-9 / 20)
  // A held tone, damped by 9 dB over 35 ms before each strike and back at its level 5 ms after it.
  for (let i = starts[0]!; i < starts.at(-1)! + 0.6 * SAMPLE_RATE; i++) {
    const note = starts.findLastIndex((start) => i >= start)
    const attack = ramp((i - starts[note]!) / (0.005 * SAMPLE_RATE))
    const next = starts[note + 1] ?? Number.POSITIVE_INFINITY
    const damp = 1 - (1 - low) * ramp((i - next) / (0.035 * SAMPLE_RATE) + 1)
    const gain = (note === 0 ? attack : low + (1 - low) * attack) * damp
    let tone = 0
    for (let h = 1; h <= 32; h++) tone += Math.sin((2 * Math.PI * 110 * h * i) / SAMPLE_RATE + h * h) / h
    signal[i]! += 0.15 * gain * tone
  }
  errorsMs(heard(signal), starts).forEach((error) => expect(error).toBeLessThan(10))
})
