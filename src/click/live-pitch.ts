import { useSyncExternalStore } from "react"
import type { ClickEvent } from "./engine.ts"
import { PitchTracker } from "./pitch.ts"
import type { SessionPlan } from "./session.ts"

/** A pitch on a take's clock. */
export interface PitchPoint {
  /** Milliseconds after the run's first beat, like `Note.atMs`; includes speaker-to-mic latency. */
  readonly atMs: number
  /** Fractional MIDI note number: A4 is 69, 440 Hz. */
  readonly midi: number
}

/**
 * The live pitch of a take, read apart from the take (`useClickTrack` returns it). Readings come up to 100 times a
 * second, so only the parts that show them subscribe: `Tuner` and `PitchTrace`. The pitch is tracked only while
 * something subscribes.
 */
export interface LivePitch {
  readonly subscribe: (listener: () => void) => () => void
  /** The newest readings, oldest first; at most `KEPT_READINGS`. They stay after the take stops. */
  readonly getReadings: () => ReadonlyArray<PitchPoint>
  /** The pitch sounding now; null in silence and once the take stops. */
  readonly getSounding: () => PitchPoint | null
}

/** The readings kept: 30 s of unbroken sound. Older ones are dropped, so a long session costs no more than a short one. */
export const KEPT_READINGS = 3000

/** A pitch counts as sounding this long after its last reading, so that a string dying away does not flicker. */
const HOLD_MS = 250

const NO_READINGS: ReadonlyArray<PitchPoint> = []

/** The readings so far. The component that calls this renders again as readings come. */
export function usePitchReadings(pitch: LivePitch): ReadonlyArray<PitchPoint> {
  return useSyncExternalStore(pitch.subscribe, pitch.getReadings, () => NO_READINGS)
}

/** The pitch sounding now, or null. The component that calls this renders again as it changes. */
export function useSoundingPitch(pitch: LivePitch): PitchPoint | null {
  return useSyncExternalStore(pitch.subscribe, pitch.getSounding, () => null)
}

/** Tracks the pitch of one run of `clickTrack` with `listen`. An app that runs it without the hook feeds one itself. */
export class PitchFeed implements LivePitch {
  private run: { readonly plan: SessionPlan; readonly tracker: PitchTracker } | null = null
  private readings = NO_READINGS
  private sounding: PitchPoint | null = null
  private readonly listeners = new Set<() => void>()

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  readonly getReadings = (): ReadonlyArray<PitchPoint> => this.readings

  readonly getSounding = (): PitchPoint | null => this.sounding

  hear(event: ClickEvent): void {
    if (event._tag === "Started") this.run = { plan: event.plan, tracker: new PitchTracker(event.plan.sampleRate) }
    if (event._tag === "Captured") this.track(event.samples, event.start)
    if (event._tag === "Failed") this.end()
  }

  /** The run has stopped: nothing sounds any more. */
  end(): void {
    this.run = null
    this.set(this.readings, null)
  }

  private track(samples: Float32Array, start: number): void {
    if (this.run === null) return
    if (this.listeners.size === 0) {
      this.sounding = null
      return
    }
    const { plan, tracker } = this.run
    const msAt = (frame: number) => ((frame - plan.startFrame) / plan.sampleRate) * 1000
    const heard = tracker.push(samples, start).map(({ frame, midi }) => ({ atMs: msAt(frame), midi }))
    const newest = heard.at(-1) ?? this.sounding
    const sounding = newest !== null && msAt(start + samples.length) - newest.atMs <= HOLD_MS ? newest : null
    if (heard.length > 0) this.set([...this.readings, ...heard].slice(-KEPT_READINGS), sounding)
    else if (sounding !== this.sounding) this.set(this.readings, sounding)
  }

  private set(readings: ReadonlyArray<PitchPoint>, sounding: PitchPoint | null): void {
    this.readings = readings
    this.sounding = sounding
    for (const listener of this.listeners) listener()
  }
}
