/**
 * alphaTab's playback of a score in MIDI ticks: its notes, its tempo changes,
 * and its master bars in the order it plays them, through repeats, alternate
 * endings and jump directions. The chart and onset readers share this, so both
 * follow the player exactly.
 */
import { midi, type model } from "@coderline/alphatab";
export type PlayedNote = {
    readonly start: number;
    readonly length: number;
    readonly key: number;
    readonly source: midi.MidiNoteSource;
};
export type TempoChange = {
    readonly tick: number;
    readonly bpm: number;
};
/**
 * alphaTab's playback of `score`: the notes of `track` (none when it is -1),
 * the tempo changes, and the master bars in play order.
 */
export declare function playScore(score: model.Score, track?: number): {
    notes: PlayedNote[];
    tempos: TempoChange[];
    masterBars: midi.MasterBarTickLookup[];
};
