import { midi } from "@coderline/alphatab"
import type { ScoreOnset } from "../../src/charts/score-onsets.ts"
import { barIndexOf } from "../../src/charts/score-rhythm.ts"
import type { TakeModel } from "./takes.ts"

export const PAD_SECONDS = 1
const TICKS_PER_QUARTER = 960

/** MIDI input to the soundfont renderer, including a low-to-high downstroke. */
export function midiOf(onsets: ReadonlyArray<ScoreOnset>, take: TakeModel, bpm: number): midi.MidiFile {
  const file = new midi.MidiFile()
  file.format = midi.MidiFileFormat.SingleTrackMultiChannel
  file.division = TICKS_PER_QUARTER
  const tickOf = (ms: number) => Math.round((ms * bpm * TICKS_PER_QUARTER) / 60_000)
  file.addEvent(new midi.TempoChangeEvent(0, 60_000_000 / bpm))
  file.addEvent(new midi.ProgramChangeEvent(0, 0, 0, 27))
  let end = 0
  for (const onset of onsets) {
    const shift = take.shiftMs(onset, barIndexOf(onset))
    if (shift === null) continue
    // The run starts PAD_SECONDS into the render, so a first note played early is still in it.
    const at = PAD_SECONDS * 1000 + onset.atMs + shift
    for (const [index, key] of onset.pitches.entries()) {
      const start = at + index * (take.stringIntervalMs ?? 0)
      file.addEvent(new midi.NoteOnEvent(0, tickOf(start), 0, key, 100))
      file.addEvent(new midi.NoteOffEvent(0, tickOf(at + onset.durationMs), 0, key, 0))
    }
    end = Math.max(end, tickOf(at + onset.durationMs))
  }
  file.addEvent(new midi.EndOfTrackEvent(0, end + TICKS_PER_QUARTER))
  return file
}
