import { useSyncExternalStore } from "react"
import type { PitchPoint } from "./pitch.ts"

/**
 * The live pitch of a take, read apart from the take (`useClickTrack` returns it). Readings come up to 100 times a
 * second, so only the parts that show them subscribe: `Tuner` and `PitchTrace`.
 */
export interface LivePitch {
  readonly subscribe: (listener: () => void) => () => void
  /** The newest readings, oldest first; at most `KEPT_READINGS`. */
  readonly getReadings: () => ReadonlyArray<PitchPoint>
}

/** The readings kept: 30 s of unbroken sound. Older ones are dropped, so a long session costs no more than a short one. */
export const KEPT_READINGS = 3000

const NO_READINGS: ReadonlyArray<PitchPoint> = []

/** The readings so far. The component that calls this renders again on each reading. */
export function usePitchReadings(pitch: LivePitch): ReadonlyArray<PitchPoint> {
  return useSyncExternalStore(pitch.subscribe, pitch.getReadings, () => NO_READINGS)
}

/** Gathers the engine's Pitch events. An app that runs `clickTrack` without the hook feeds one itself. */
export class PitchFeed implements LivePitch {
  private readings = NO_READINGS
  private readonly listeners = new Set<() => void>()

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  readonly getReadings = (): ReadonlyArray<PitchPoint> => this.readings

  add(reading: PitchPoint): void {
    this.set([...this.readings.slice(1 - KEPT_READINGS), reading])
  }

  clear(): void {
    this.set(NO_READINGS)
  }

  private set(readings: ReadonlyArray<PitchPoint>): void {
    this.readings = readings
    for (const listener of this.listeners) listener()
  }
}
