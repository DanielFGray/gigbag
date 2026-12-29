/**
 * The synthetic take fixtures' scripts (test/fixtures/takes): the same roster
 * the real-take test set records, each with the timing error put in on
 * purpose. The builder renders each take's audio from these, and each saved
 * report's note (`*.note.json`) carries the same sentence as `intended`.
 */
import type { ScoreOnset } from "../../src/charts/score-onsets.ts"
type ScoreName = "line" | "chords"

export type TakeModel = {
  /** The take's name, and the stem of its fixture files. */
  readonly name: string
  readonly score: ScoreName
  /**
   * The error put in on purpose: the shift in ms of the note played for
   * `onset`, which sits in master bar `bar` (from 0), or null to leave the
   * onset unplayed. The played time is `onset.atMs + shiftMs` on the take
   * file's click grid, which the session's measured latency removes.
   */
  readonly shiftMs: (onset: Pick<ScoreOnset, "atMs">, bar: number) => number | null
  /** Time between successive strings in a downstroke; omitted for simultaneous attacks. */
  readonly stringIntervalMs?: number
  /** The note of the errors put in on purpose, saved beside the report. */
  readonly intended: string
}

/** An eighth-note run at 120 BPM: onsets on a 500 ms grid are on the beat. */
export const isOnBeat = (atMs: number) => atMs % 500 === 0

export const TAKES: ReadonlyArray<TakeModel> = [
  {
    name: "clean",
    score: "line",
    shiftMs: () => 0,
    intended: "Every note on the click. The report should read tight and on the pulse.",
  },
  {
    name: "rushed",
    score: "line",
    shiftMs: () => -40,
    intended:
      "Every note 40 ms early. A constant shift is the student's pulse, not placement: the report should say the pulse rushed ~40 ms in every bar, with the notes leaning early and placements near 0.",
  },
  {
    name: "dragged",
    score: "line",
    shiftMs: () => 40,
    intended:
      "Every note 40 ms late. A constant shift is the student's pulse, not placement: the report should say the pulse dragged ~40 ms in every bar, with the notes leaning late and placements near 0.",
  },
  {
    name: "speed-up",
    score: "line",
    shiftMs: ({ atMs }) => -atMs * 0.011,
    intended:
      "The student speeds up steadily, about 1.1% fast: notes arrive ever earlier against the click, to about 90 ms by the last note. A ramp reads as drift: the pulse should slope earlier bar by bar with placements near 0.",
  },
  {
    name: "lost-place",
    score: "line",
    shiftMs: (_, bar) => (bar === 2 ? null : 0),
    intended:
      "The student loses their place and bar 3 goes by unplayed, then rejoins the click on bar 4's first beat. Bar 3 should read all missed and the rest tight, with the pulse steady.",
  },
  {
    name: "offbeats-early",
    score: "line",
    shiftMs: ({ atMs }) => (isOnBeat(atMs) ? 0 : -40),
    intended:
      "Every offbeat 40 ms early, the on-beats on the click. Drift fits on-beat notes only, so the offbeats should read as early placements with the pulse steady.",
  },
  {
    name: "offbeats-late",
    score: "line",
    shiftMs: ({ atMs }) => (isOnBeat(atMs) ? 0 : 40),
    intended:
      "Every offbeat 40 ms late, the on-beats on the click. Drift fits on-beat notes only, so the offbeats should read as late placements with the pulse steady.",
  },
  {
    name: "strummed-chords",
    score: "chords",
    shiftMs: () => 30,
    stringIntervalMs: 8,
    intended:
      "Eight low-to-high strummed chords, strings 8 ms apart, every strum starts 30 ms late. A constant shift is the student's pulse: the report should say the pulse dragged ~30 ms, with the strums leaning late and placements near 0.",
  },
]
