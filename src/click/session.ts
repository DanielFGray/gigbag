import { Listener } from "./listener.ts"
import { clickBias, median } from "./timing.ts"

/** When the count-in clicks sound and when the run starts, in AudioContext frames. */
export interface SessionPlan {
  readonly sampleRate: number
  /** Context frame at which the first count-in click is scheduled. */
  readonly firstClick: number
  /** The count-in's beat, which is steady. */
  readonly framesPerBeat: number
  readonly countInBeats: number
  /**
   * Context frame of the run's first beat, from which notes are timed. On a
   * steady click it is the click after the count-in; before a pick-up that
   * starts off the beat it falls between clicks.
   */
  readonly startFrame: number
}

export type SessionEvent =
  /** `clickLeak` is the instrument-band flux of a click alone (Listener.clickLeak), reported to compare rooms and speakers. */
  | { readonly _tag: "MeasuredLatency"; readonly latencyMs: number; readonly clickLeak: number }
  /** Too few count-in clicks reached the mic to measure the latency. Notes still follow. */
  | { readonly _tag: "MissedClick" }
  /**
   * A note start, `atMs` after the moment the first beat after the count-in
   * was scheduled to sound. The time includes the speaker-to-mic latency:
   * subtract it to place the note against the click the player heard.
   */
  | { readonly _tag: "Note"; readonly atMs: number }
  /** The mic stream skipped `frames` frames. Notes just after the gap may be missed. */
  | { readonly _tag: "Dropout"; readonly frames: number }

/**
 * One take: a count-in that measures the latency, then the notes played.
 *
 * During the count-in the session looks for each click in the mic stream,
 * keeping candidate detections across all count-in beats and choosing the
 * largest consistent cluster (within ±15 ms). The median of that cluster is
 * the latency. A click can be lost, for example to a gap in the mic stream, or
 * masked by a stray transient; the latency is missed only when fewer than half
 * the count-in clicks agree, as with headphones. The count-in also measures
 * how much of each click leaks into the instrument bands, which sets how far
 * a note must rise to count (Listener.clickLeak).
 *
 * Notes count from halfway between the count-in's last click and the run's
 * start (`startFrame`), as the mic hears them: so a note on the count-in's
 * last click never counts, and a slightly early first note does. Notes heard before the count-in ends wait until it does.
 */
interface ClickCandidate {
  readonly beat: number
  readonly latency: number
  readonly arrival: number
  leak?: number
}

const largestCluster = (candidates: ReadonlyArray<ClickCandidate>, tolerance: number): Array<ClickCandidate> => {
  let best: Array<ClickCandidate> = []
  let bestSpread = Number.POSITIVE_INFINITY
  for (const center of candidates) {
    // At most one candidate per beat may join a cluster (the closest to the center).
    const byBeat = new Map<number, ClickCandidate>()
    for (const candidate of candidates) {
      if (Math.abs(candidate.latency - center.latency) > tolerance) continue
      const existing = byBeat.get(candidate.beat)
      if (
        existing === undefined ||
        Math.abs(candidate.latency - center.latency) < Math.abs(existing.latency - center.latency)
      ) {
        byBeat.set(candidate.beat, candidate)
      }
    }
    const cluster = [...byBeat.values()]
    if (cluster.length < best.length) continue
    let min = Number.POSITIVE_INFINITY
    let max = Number.NEGATIVE_INFINITY
    for (const candidate of cluster) {
      if (candidate.latency < min) min = candidate.latency
      if (candidate.latency > max) max = candidate.latency
    }
    const spread = max - min
    if (cluster.length > best.length || spread < bestSpread) {
      best = cluster
      bestSpread = spread
    }
  }
  return best
}

export class Session {
  private readonly plan: SessionPlan
  private listener: Listener
  private readonly bias: number
  private readonly candidates: Array<ClickCandidate> = []
  private readonly centers: Array<number> = []
  private nextClick = 0
  /** The frame from which notes count, once the count-in is over. */
  private earliest: number | undefined
  private readonly waiting: Array<number> = []
  /** Heard count-in clicks whose leak the listener cannot measure yet. */
  private readonly unmeasuredLeaks: Array<ClickCandidate> = []
  private readonly clickLeaks: Array<number> = []

  constructor(plan: SessionPlan) {
    this.plan = plan
    this.listener = new Listener(plan.sampleRate)
    this.bias = clickBias(plan.sampleRate)
  }

  /** The context frame at which count-in click `beat` is scheduled, the first being 0. */
  static clickFrame(plan: SessionPlan, beat: number): number {
    return plan.firstClick + Math.round(beat * plan.framesPerBeat)
  }

  hear(samples: Float32Array, start: number): Array<SessionEvent> {
    const events: Array<SessionEvent> = []
    // A busy audio thread can skip blocks. The listener cannot analyse across
    // the gap, so a new one starts after it; the latency stays.
    const expected = this.listener.expects
    if (!Number.isNaN(expected) && start !== expected) {
      events.push({ _tag: "Dropout", frames: start - expected })
      this.listener = new Listener(this.plan.sampleRate)
      this.listener.clickLeak = this.clickLeak()
      this.unmeasuredLeaks.length = 0
    }
    // A note the listener could not place goes untimed.
    for (const note of this.listener.push(samples, start)) if (note.frame !== undefined) this.waiting.push(note.frame)
    this.measureLeaks()
    while (this.earliest === undefined) {
      const measured = this.measureNextClick()
      if (measured === "pending") break
      for (const candidate of measured) {
        this.candidates.push(candidate)
        this.unmeasuredLeaks.push(candidate)
        if (!this.centers.some((center) => Math.abs(candidate.latency - center) <= this.searchRadius())) {
          this.centers.push(candidate.latency)
        }
      }
      this.nextClick++
      if (this.nextClick === this.plan.countInBeats) events.push(this.endCountIn())
    }
    if (this.earliest === undefined) return events
    const { sampleRate, startFrame } = this.plan
    for (const onset of this.waiting.splice(0))
      if (onset >= this.earliest) events.push({ _tag: "Note", atMs: ((onset - startFrame) / sampleRate) * 1000 })
    return events
  }

  private endCountIn(): SessionEvent {
    const { sampleRate, countInBeats, startFrame } = this.plan
    // Halfway from the count-in's last click to the run's start: half a beat on
    // a steady click, less before a pick-up that starts off the beat.
    const lastClick = Session.clickFrame(this.plan, countInBeats - 1)
    const heardFirstBeat = (latency: number) => (lastClick + startFrame) / 2 + latency
    const cluster = largestCluster(this.candidates, this.searchRadius())
    if (cluster.length < countInBeats / 2) {
      // What the count-in took for clicks were other sounds, such as notes
      // played over headphones; their levels would hide every later note.
      this.unmeasuredLeaks.length = 0
      this.clickLeaks.length = 0
      this.listener.clickLeak = 0
      this.earliest = heardFirstBeat(0)
      return { _tag: "MissedClick" }
    }
    const members = new Set(cluster)
    for (let i = this.unmeasuredLeaks.length - 1; i >= 0; i--) {
      if (!members.has(this.unmeasuredLeaks[i]!)) this.unmeasuredLeaks.splice(i, 1)
    }
    this.clickLeaks.length = 0
    for (const candidate of cluster) if (candidate.leak !== undefined) this.clickLeaks.push(candidate.leak)
    this.listener.clickLeak = this.clickLeak()
    const latency = median(cluster.map((candidate) => candidate.latency))
    this.earliest = heardFirstBeat(latency)
    return { _tag: "MeasuredLatency", latencyMs: (latency / sampleRate) * 1000, clickLeak: this.clickLeak() }
  }

  /**
   * Candidate latencies and arrivals for the next count-in click, once the mic
   * has had time to hear it. Searches the full window so a stray beat-0
   * transient cannot blind calibration, and also searches narrowly around each
   * previously seen latency center so a loud transient later in the beat does
   * not mask a real click.
   */
  private measureNextClick(): ReadonlyArray<ClickCandidate> | "pending" {
    const { sampleRate, framesPerBeat } = this.plan
    const beat = this.nextClick
    const scheduled = Session.clickFrame(this.plan, beat)
    const radius = this.searchRadius()
    const to = scheduled + Math.min(framesPerBeat, MAX_LATENCY_SECONDS * sampleRate)
    if (this.listener.analysedUpTo < to) return "pending"
    const found: Array<ClickCandidate> = []
    const fullArrival = this.listener.clickArrival(scheduled, to)
    if (fullArrival !== undefined)
      found.push({ beat, latency: fullArrival - this.bias - scheduled, arrival: fullArrival })
    for (const center of this.centers) {
      if (found.some((candidate) => Math.abs(candidate.latency - center) <= radius)) continue
      const from = scheduled + center + this.bias - radius
      const end = scheduled + center + this.bias + radius
      if (this.listener.analysedUpTo < end) continue
      const arrival = this.listener.clickArrival(from, end)
      if (arrival !== undefined) found.push({ beat, latency: arrival - this.bias - scheduled, arrival })
    }
    return found
  }

  private searchRadius(): number {
    return CLICK_SEARCH_SECONDS * this.plan.sampleRate
  }

  /**
   * Measures the leak of each heard count-in click once the listener has
   * analysed past it. The median keeps a stray note in the count-in from
   * raising the note threshold.
   */
  private measureLeaks(): void {
    let changed = false
    while (this.unmeasuredLeaks.length > 0) {
      const candidate = this.unmeasuredLeaks[0]!
      const leak = this.listener.leakAt(candidate.arrival)
      if (leak === undefined) break
      this.unmeasuredLeaks.shift()
      candidate.leak = leak
      if (this.earliest !== undefined) this.clickLeaks.push(leak)
      changed = true
    }
    if (!changed) return
    if (this.earliest === undefined) {
      const cluster = largestCluster(this.candidates, this.searchRadius())
      this.clickLeaks.length = 0
      for (const candidate of cluster) if (candidate.leak !== undefined) this.clickLeaks.push(candidate.leak)
    }
    this.listener.clickLeak = this.clickLeak()
  }

  private clickLeak(): number {
    return this.clickLeaks.length === 0 ? 0 : median(this.clickLeaks)
  }
}

const MAX_LATENCY_SECONDS = 0.5
const CLICK_SEARCH_SECONDS = 0.015
