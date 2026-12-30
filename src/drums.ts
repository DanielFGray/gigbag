/**
 * The pieces of a drum kit, named once for everyone who plays them: the voice id
 * the exercise model uses, the name the editor shows on a row, and alphaTab's
 * alphaTex articulation name (alphaTab reads that name case-insensitively).
 * The keys are the inventory; the voice union and its value list derive from it.
 */
import { Struct } from "effect"

export const KIT = {
  crash: { name: "Crash", tex: "CrashHighHit" },
  ride: { name: "Ride", tex: "RideMiddle" },
  closedHiHat: { name: "Hi-hat", tex: "HiHatClosed" },
  openHiHat: { name: "Open hat", tex: "HiHatOpen" },
  highTom: { name: "Tom 1", tex: "HighTomHit" },
  midTom: { name: "Tom 2", tex: "MidTomHit" },
  snare: { name: "Snare", tex: "SnareHit" },
  lowTom: { name: "Floor tom", tex: "LowTomHit" },
  kick: { name: "Kick", tex: "KickHit" },
  pedalHiHat: { name: "Hat pedal", tex: "PedalHiHatHit" },
} as const

/** A kit piece as the exercise model names it. */
export type Voice = keyof typeof KIT

/** The kit's voices, in the table's order. */
export const VOICES: ReadonlyArray<Voice> = Struct.keys(KIT)
