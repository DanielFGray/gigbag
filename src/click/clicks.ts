import { Iterable, Schema } from "effect"
import { countInBeats } from "./click.ts"

/** One click: when it sounds, in seconds after the count-in's first click, and whether it starts a bar or a beat group. */
export interface Click {
  readonly seconds: number
  readonly accent: boolean
}

/** What the click plays: a steady count-in, then the run's clicks. */
export interface Clicks {
  /** `beats` clicks `secondsPerBeat` apart from 0, `beatsPerBar` to a bar, those at `accents` accented. */
  readonly countIn: CountIn
  /**
   * When the run starts, in seconds after the count-in's first click: the
   * moment notes are timed from (`Note.atMs`). It falls between clicks before
   * a pick-up that starts off the beat.
   */
  readonly startSeconds: number
  /**
   * The run's clicks in time order. They may go on until the click is stopped
   * (`steadyClicks`) or end with the run (`scoreClicks`). Each iteration
   * starts again from the first, so one value serves any number of takes.
   */
  readonly clicks: Iterable<Click>
}

export const CountIn = Schema.Struct({
  beats: Schema.Finite,
  beatsPerBar: Schema.Finite,
  /** The accented clicks of a bar, counted from 0. */
  accents: Schema.Array(Schema.Finite),
  secondsPerBeat: Schema.Finite,
})
export type CountIn = typeof CountIn.Type

/**
 * A click at one tempo until stopped: `bpm` clicks a minute, `beatsPerBar` to
 * a bar, the first of each accented, after a count-in of
 * `countInBeats(beatsPerBar)`.
 */
export const steadyClicks = (bpm: number, beatsPerBar: number): Clicks => {
  const secondsPerBeat = 60 / bpm
  const beats = countInBeats(beatsPerBar)
  const countIn = { beats, beatsPerBar, accents: [0], secondsPerBeat }
  return {
    countIn,
    startSeconds: beats * secondsPerBeat,
    clicks: Iterable.makeBy((n) => gridClick(beats + n, countIn)),
  }
}

/** The count-in's clicks, then the run's: everything the click plays, in order. */
export const playOrder = ({ countIn, clicks }: Clicks): Iterable<Click> =>
  Iterable.appendAll(
    Iterable.makeBy((n) => gridClick(n, countIn), { length: countIn.beats }),
    clicks,
  )

/**
 * Click `n` of a steady grid. Each time is computed from its index, so no
 * rounding adds up over a long session.
 */
const gridClick = (n: number, { secondsPerBeat, beatsPerBar, accents }: CountIn): Click => ({
  seconds: n * secondsPerBeat,
  accent: accents.includes(n % beatsPerBar),
})
