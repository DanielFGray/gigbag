/**
 * Grades a take heard over a score (docs/design/score-practice.md): the one
 * chain from the note times the click engine heard to the report a view draws
 * and an app saves.
 */
import type { model } from "@coderline/alphatab"
import type { Envelope } from "../click/envelope.ts"
import { tolerance } from "../click/timing.ts"
import type { PitchNote } from "./pitch-notes.ts"
import { alignTake } from "./score-align.ts"
import { type ScoreOnsetOptions, scoreOnsets } from "./score-onsets.ts"
import { attachPitches, gradePitch } from "./score-pitch.ts"
import { type ScoreTakeReport, scoreTakeReport } from "./score-report.ts"
import { rhythmLabels } from "./score-rhythm.ts"

/** What the click engine heard: `Take`'s fields, once the count-in has measured the latency. */
export interface HeardTake {
  /** Each note's `atMs`, the latency still in it. */
  readonly notesMs: ReadonlyArray<number>
  readonly latencyMs: number
  readonly envelope: Envelope
}

/**
 * The report of `take` played over `run` of `score`. With `pitches`, the take's
 * transcribed notes on the click's clock after latency (`transcribeTake`),
 * pitch helps the alignment and each onset gets a pitch grade; without them the
 * report is timing only. A drum track is graded for timing only either way.
 */
export function gradeTake(
  score: model.Score,
  run: ScoreOnsetOptions,
  take: HeardTake,
  pitches?: ReadonlyArray<PitchNote>,
): ScoreTakeReport<Envelope> {
  const written = scoreOnsets(score, run)
  const playedMs = take.notesMs.map((atMs) => atMs - take.latencyMs)
  const heard = score.tracks[run.track]?.isPercussion ? undefined : pitches
  const alignment = alignTake(heard === undefined ? playedMs : attachPitches(playedMs, heard), written)
  // The whole piece is labelled, so that a run's first note keeps the figure the score puts it in.
  const piece = scoreOnsets(score, { track: run.track, speed: run.speed })
  const labels = new Map(rhythmLabels(piece).map((label, i) => [piece[i]!.tick, label]))
  // A run that leaves a repeat early plays nothing the whole piece does not, so every tick has its label.
  return scoreTakeReport(
    alignment,
    written.map((onset) => labels.get(onset.tick)!),
    tolerance,
    {
      envelope: take.envelope,
      run,
      ...(heard === undefined ? {} : { pitch: gradePitch(alignment, heard) }),
    },
  )
}
