/**
 * The pieces of a drum kit, named once for everyone who plays them: the voice id
 * the exercise model uses, the name the editor shows on a row, and alphaTab's
 * alphaTex articulation name (alphaTab reads that name case-insensitively).
 */
export const VOICES = [
  "crash",
  "ride",
  "closedHiHat",
  "openHiHat",
  "highTom",
  "midTom",
  "snare",
  "lowTom",
  "kick",
  "pedalHiHat",
] as const

/** A kit piece as the exercise model names it. */
export type Voice = (typeof VOICES)[number]

/** Each voice's name on an editor row and alphaTex articulation name, top-down in staff order. */
export const KIT: Record<Voice, { readonly name: string; readonly tex: string }> = {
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
}
