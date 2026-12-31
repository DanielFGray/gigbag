/**
 * alphaTab's playback of a score in MIDI ticks: its notes, its tempo changes,
 * and its master bars in the order it plays them, through repeats, alternate
 * endings and jump directions. The chart and onset readers share this, so both
 * follow the player exactly.
 */
import { midi, type model } from "@coderline/alphatab"

export type PlayedNote = {
  readonly start: number
  readonly length: number
  readonly key: number
  readonly source: midi.MidiNoteSource
}
export type TempoChange = { readonly tick: number; readonly bpm: number }

/**
 * alphaTab's playback of `score`: the notes of `track` (none when it is -1),
 * the tempo changes, and the master bars in play order.
 */
export function playScore(score: model.Score, track = -1) {
  const notes: Array<PlayedNote> = []
  const tempos: Array<TempoChange> = []
  const generator = new midi.MidiFileGenerator(score, null, {
    addNote: (noteTrack, start, length, key, _velocity, _channel, source) => {
      if (noteTrack === track) notes.push({ start, length, key, source })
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
