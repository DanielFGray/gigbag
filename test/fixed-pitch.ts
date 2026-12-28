import type { LivePitch, PitchPoint } from "../src/click/live-pitch.ts"

/** A live pitch that never changes: `readings`, the newest one sounding. */
export const fixedPitch = (...readings: ReadonlyArray<PitchPoint>): LivePitch => ({
  subscribe: () => () => {},
  getReadings: () => readings,
  getSounding: () => readings.at(-1) ?? null,
})
