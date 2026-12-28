import { midiOfHz } from "./pitch.ts"

/**
 * Tuning targets and the words a tuner shows. Guitar tuning picks the nearest
 * standard string, so a player tuning one string sees its name and how far
 * off it is; chromatic picks the nearest semitone. Positive cents are sharp.
 */

export type TuningMode = "guitar" | "chromatic"

/** One string of standard guitar tuning. */
export interface GuitarString {
  /** MIDI note number: E2 is 40, A4 is 69. */
  readonly midi: number
  /** The note with its octave, such as `E2`. */
  readonly name: string
  /** What the player calls the string, such as `6th string`. */
  readonly label: string
}

/** Standard guitar tuning, lowest string first: E2 A2 D3 G3 B3 E4. */
export const GUITAR_STANDARD_TUNING: ReadonlyArray<GuitarString> = [
  { midi: 40, name: "E2", label: "6th string" },
  { midi: 45, name: "A2", label: "5th string" },
  { midi: 50, name: "D3", label: "4th string" },
  { midi: 55, name: "G3", label: "3rd string" },
  { midi: 59, name: "B3", label: "2nd string" },
  { midi: 64, name: "E4", label: "1st string" },
]

/** The target note's name, in sharps, with octave: MIDI 60 is C4, 69 is A4. */
export const noteName = (midi: number): string => {
  const rounded = Math.round(midi)
  const name = NOTES[((rounded % 12) + 12) % 12]!
  return `${name}${Math.floor(rounded / 12) - 1}`
}

/** How close to the target counts as in tune, in cents either side. */
export const IN_TUNE_CENTS = 5

/** What the player should do with a pitch at `cents` from its target. */
export const tuningStatus = (cents: number): string =>
  Math.abs(cents) <= IN_TUNE_CENTS ? "in tune" : cents > 0 ? "tune down" : "tune up"

/** A signed cents reading with its unit: `+12 cents`, `−4 cents`, `±0 cents`. */
export const signedCents = (cents: number): string => {
  const rounded = Math.round(cents)
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "±"
  return `${sign}${Math.abs(rounded)} cents`
}

/** A pitch compared with what `mode` tunes it to. */
export interface TunedPitch {
  /** The input frequency. */
  readonly hz: number
  /** The input's fractional MIDI note number. */
  readonly midi: number
  /** The target's MIDI note number. */
  readonly targetMidi: number
  /** The target's note name with octave. */
  readonly note: string
  /** Cents from the target: positive is sharp, negative is flat. */
  readonly cents: number
  /** True within `IN_TUNE_CENTS` either side of the target. */
  readonly inTune: boolean
  /** The nearest standard guitar string in guitar mode; null in chromatic mode. */
  readonly string: GuitarString | null
}

/** Compares `hz` with the nearest standard guitar string or nearest semitone. */
export function tunePitch(hz: number, mode: TuningMode): TunedPitch {
  if (!(hz > 0) || !Number.isFinite(hz)) throw new RangeError(`pitch ${hz} Hz is not a positive frequency`)
  const midi = midiOfHz(hz)
  if (mode === "guitar") {
    let string = GUITAR_STANDARD_TUNING[0]!
    for (const candidate of GUITAR_STANDARD_TUNING) {
      if (Math.abs(midi - candidate.midi) < Math.abs(midi - string.midi)) string = candidate
    }
    const cents = (midi - string.midi) * 100
    return {
      hz,
      midi,
      targetMidi: string.midi,
      note: string.name,
      cents,
      inTune: Math.abs(cents) <= IN_TUNE_CENTS,
      string,
    }
  }
  const targetMidi = Math.round(midi)
  const cents = (midi - targetMidi) * 100
  return {
    hz,
    midi,
    targetMidi,
    note: noteName(targetMidi),
    cents,
    inTune: Math.abs(cents) <= IN_TUNE_CENTS,
    string: null,
  }
}

const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
