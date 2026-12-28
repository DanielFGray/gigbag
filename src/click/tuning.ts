import { STANDARD_TUNING } from "../charts/voicing.ts"

/** `guitar` tunes to the nearest string of standard tuning, `chromatic` to the nearest semitone. */
export type TuningMode = "guitar" | "chromatic"

export interface GuitarString {
  readonly midi: number
  /** What the player calls it, such as `6th string`. */
  readonly label: string
}

/** The strings of standard guitar tuning, lowest first. */
export const GUITAR_STRINGS: ReadonlyArray<GuitarString> = STANDARD_TUNING.map((midi, i) => ({
  midi,
  label: `${["6th", "5th", "4th", "3rd", "2nd", "1st"][i]} string`,
}))

/** The nearest note's name, in sharps, with its octave: MIDI 60 is C4, 69 is A4. */
export const noteName = (midi: number): string => {
  const rounded = Math.round(midi)
  return `${NOTES[((rounded % 12) + 12) % 12]}${Math.floor(rounded / 12) - 1}`
}

const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

/** How close to the target counts as in tune, in cents either side. */
export const IN_TUNE_CENTS = 5

/** A signed cents reading with its unit: `+12 cents`, `−4 cents`, `±0 cents`. */
export const signedCents = (cents: number): string => {
  const rounded = Math.round(cents)
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "±"
  return `${sign}${Math.abs(rounded)} cents`
}

/** A pitch compared with the note `mode` tunes it to. */
export interface TunedPitch {
  readonly targetMidi: number
  /** Cents from the target: positive is sharp, negative is flat. */
  readonly cents: number
  /** What the player should do; "in tune" within `IN_TUNE_CENTS` of the target. */
  readonly status: "in tune" | "tune up" | "tune down"
}

/** Compares a fractional MIDI pitch with the nearest guitar string or semitone. */
export function tunePitch(midi: number, mode: TuningMode): TunedPitch {
  const targetMidi =
    mode === "chromatic"
      ? Math.round(midi)
      : STANDARD_TUNING.reduce((near, string) => (Math.abs(midi - string) < Math.abs(midi - near) ? string : near))
  const cents = (midi - targetMidi) * 100
  return {
    targetMidi,
    cents,
    status: Math.abs(cents) <= IN_TUNE_CENTS ? "in tune" : cents > 0 ? "tune down" : "tune up",
  }
}
