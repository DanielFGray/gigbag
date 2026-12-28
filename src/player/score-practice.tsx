import { Effect, Fiber, Stream } from "effect"
import { useCallback, useEffect, useRef, useState } from "react"
import type { model } from "@coderline/alphatab"
import { type Clicks, playOrder } from "../click/clicks.ts"
import { type ClickEvent, clickTrack } from "../click/engine.ts"
import type { Envelope } from "../click/envelope.ts"
import { type LivePitch, PitchFeed } from "../click/live-pitch.ts"
import { PitchTrace } from "../click/pitch-trace.tsx"
import { type RecordedTake, TakeRecorder } from "../click/recording.ts"
import { MISSED_CLICK } from "../click/report.ts"
import type { SessionPlan } from "../click/session.ts"
import { NEW_TAKE, type Take } from "../click/take.ts"
import { barsOfBeatSpan, type BarSpan } from "../charts/score-bars.ts"
import {
  type RunBar,
  scoreClicks,
  type ScoreOnset,
  type ScoreOnsetOptions,
  scoreOnsets,
  scoreRunBars,
} from "../charts/score-onsets.ts"
import type { ScoreTakeReport } from "../charts/score-report.ts"
import { markTake } from "../charts/take-marks.ts"
import { type TranscribeOptions, transcribeTake } from "../charts/take-pitch.ts"
import { gradeTake } from "../charts/score-take.ts"
import { partProps, type Parts } from "./parts.ts"
import { TakeResult, type TakeResultParts } from "./take-result.tsx"
import type { UseScorePlayer } from "./use-score-player.ts"

export type ScorePracticeParts = TakeResultParts & Parts<"practice" | "listen" | "status" | "notice" | "trace">

export interface ScorePracticeProps {
  /** The parsed score the player draws: the app passes the same object to `useScorePlayer` as `{ score }`. */
  readonly score: model.Score
  /** The player under this part. A take uses its drawn track, selection and speed, and marks its score. */
  readonly player: Pick<UseScorePlayer, "state" | "actions">
  /** The drawn bars, as the app passes them to `useScorePlayer`; a take covers them when nothing is selected. */
  readonly bars?: BarSpan | null
  /** The `Mic` to listen on; null or missing for the browser's default. */
  readonly micId?: string | null
  /** Where the pitch worker and its files are served, when not where `gigbag.js/vite` puts them. */
  readonly transcribe?: TranscribeOptions
  /** A graded take and its audio, for the app to save. */
  readonly onTake?: (report: ScoreTakeReport<Envelope>, recorded: RecordedTake) => void
  readonly parts?: ScorePracticeParts
}

/** What one press of Listen set out to play. */
interface Attempt {
  readonly score: model.Score
  readonly run: ScoreOnsetOptions
  readonly clicks: Clicks
  readonly expected: ReadonlyArray<ScoreOnset>
  readonly bars: ReadonlyArray<RunBar>
  /** Each click's time in ms after the run's first beat, the count-in's first first. */
  readonly clickMs: ReadonlyArray<number>
}

/** The take listens this long past the run's last bar, for a late last note. */
const TAIL_MS = 600

/**
 * Practice over the score player: Listen counts in and clicks the selected bars
 * (else the drawn ones, else the whole score) at the score's meter and tempo,
 * hears the player, and shows the graded take. The score keeps the marks of
 * the take until the next one starts.
 */
export function ScorePractice({ score, player, bars, micId, transcribe, onTake, parts }: ScorePracticeProps) {
  const { state, actions } = player
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [grading, setGrading] = useState(false)
  const [take, setTake] = useState<Take>(NEW_TAKE)
  const [pitch, setPitch] = useState<LivePitch>(() => new PitchFeed())
  const [result, setResult] = useState<{ score: model.Score; report: ScoreTakeReport<Envelope> } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const latest = useRef({ micId, transcribe, onTake })
  latest.current = { micId, transcribe, onTake }
  const report = result?.score === score ? result.report : null

  const listen = () => {
    const track = state.track
    if (track === null) return
    actions.pause()
    const selected = state.selection === null ? (bars ?? undefined) : barsOfBeatSpan(state.selection)
    const run: ScoreOnsetOptions = { track, bars: selected, speed: state.speed }
    const clicks = scoreClicks(score, run)
    const expected = scoreOnsets(score, run)
    setResult(null)
    setTake(NEW_TAKE)
    if (clicks === undefined || expected.length === 0) return setNotice("These bars have no notes to play.")
    setNotice(null)
    const clickMs = Array.from(playOrder(clicks), (click) => (click.seconds - clicks.startSeconds) * 1000)
    setAttempt({ score, run, clicks, expected, bars: scoreRunBars(score, run), clickMs })
  }

  const stop = () => {
    setAttempt(null)
    setGrading(false)
    setNotice("Take stopped. Nothing was graded.")
  }

  useEffect(() => {
    if (attempt === null) return
    const { score, run, clicks } = attempt
    const recorder = new TakeRecorder()
    const feed = new PitchFeed()
    setPitch(feed)
    const runEndMs = attempt.bars.at(-1)!.endMs
    let plan: SessionPlan | undefined
    // The take is over once the mic has passed the run's end, or at once when it cannot be graded. A failed
    // analysis sends no more blocks and leaves the stream open.
    const over = (event: ClickEvent) => {
      if (event._tag === "MissedClick" || event._tag === "Failed") return true
      const { latencyMs } = recorder.take
      if (event._tag !== "Captured" || plan === undefined || latencyMs === null) return false
      const last = plan.startFrame + ((runEndMs + latencyMs + TAIL_MS) / 1000) * plan.sampleRate
      return event.start + event.samples.length >= last
    }

    const grade = Effect.gen(function* () {
      feed.end()
      const heard = recorder.take
      const recorded = recorder.finish(clicks)
      const { latencyMs, envelope, notesMs } = heard
      if (heard.failure !== null) return setNotice(heard.failure)
      if (latencyMs === null || recorded === null) return setNotice(`${MISSED_CLICK} This take was not graded.`)
      setGrading(true)
      const pitches = score.tracks[run.track]?.isPercussion
        ? undefined
        : yield* Effect.tryPromise(() => transcribeTake(recorded, latest.current.transcribe)).pipe(
            Effect.tapError((error) => Effect.logWarning("The take's pitch could not be read", error)),
            Effect.tapError(() =>
              Effect.sync(() => setNotice("Pitch could not be read, so this take is graded on timing only.")),
            ),
            Effect.orElseSucceed(() => undefined),
          )
      const graded = gradeTake(score, run, { notesMs, latencyMs, envelope }, pitches)
      setResult({ score, report: graded })
      latest.current.onTake?.(graded, recorded)
    })

    const { micId } = latest.current
    // One fiber hears the take and grades it: Stop ends the hearing, a new score or an unmount ends either.
    // The stream's end releases the mic.
    const attempted = Effect.runFork(
      clickTrack({ clicks, listen: true, ...(micId ? { micId } : {}) }).pipe(
        Stream.tap((event) =>
          Effect.sync(() => {
            if (event._tag === "Started") plan = event.plan
            feed.hear(event)
            setTake(recorder.hear(event))
          }),
        ),
        Stream.takeUntil(over),
        Stream.runDrain,
        Effect.andThen(grade),
        // The app's `onTake`, or a bug: the player is told, and the part listens again.
        Effect.catchDefect((defect) =>
          Effect.logError("The take failed", defect).pipe(
            Effect.andThen(
              Effect.sync(() => {
                const reason = defect instanceof Error ? defect.message : String(defect)
                setNotice(`This take failed: ${reason}. Press Listen to try again.`)
              }),
            ),
          ),
        ),
        Effect.andThen(Effect.sync(() => setAttempt(null))),
      ),
    )
    return () => {
      Effect.runFork(Fiber.interrupt(attempted))
      feed.end()
      setGrading(false)
    }
  }, [attempt])

  // A take belongs to the score it was started on.
  useEffect(() => () => setAttempt(null), [score])

  // The click keeps time alone: the player stays silent while a take runs.
  useEffect(() => {
    if (attempt !== null && state.playing) actions.pause()
  }, [attempt, state.playing, actions])

  useEffect(() => {
    if (report === null) return
    const unmark = markTake(score, report)
    actions.redraw()
    return () => {
      unmark()
      actions.redraw()
    }
  }, [score, report, actions])

  // Stable, so that the result, which is costly to draw, renders only for a new report.
  const loopBar = useCallback(
    (bar: number) => {
      actions.stop()
      actions.clearSelection()
      actions.selectBars({ first: bar, last: bar })
      actions.setLoop(true)
      actions.play()
    },
    [actions],
  )

  const running = attempt !== null && !grading
  return (
    <div {...partProps(parts, "practice")}>
      <button
        {...partProps(parts, "listen")}
        type="button"
        aria-pressed={running}
        disabled={grading || state.track === null}
        title={state.track === null ? "The score is still loading." : undefined}
        onClick={running ? stop : listen}
      >
        {grading ? "Grading…" : running ? "Stop" : "Listen"}
      </button>
      <p {...partProps(parts, "status")} role="status">
        {grading ? "Grading the take…" : running ? takeWords(take, attempt.clicks.countIn.beats) : ""}
      </p>
      {notice !== null && (
        <p {...partProps(parts, "notice")} role="alert">
          {notice}
        </p>
      )}
      {running && (
        <PitchTrace
          {...pageOf(attempt, take.beat)}
          expected={attempt.expected}
          pitch={pitch}
          latencyMs={take.latencyMs}
          parts={{ root: parts?.trace ?? {} }}
        />
      )}
      {report !== null && <TakeResult score={score} report={report} onBar={loopBar} parts={parts} />}
    </div>
  )
}

/** What the player should do now. */
function takeWords({ device, beat, latencyMs }: Take, countIn: number): string {
  if (device === null) return "Opening the microphone…"
  if (beat === null) return "Starting…"
  if (latencyMs === null) return `Count-in ${Math.min(beat, countIn - 1) + 1} of ${countIn}.`
  return "Play."
}

/** The trace's page: two bars of the run, turned as the click reaches them. */
function pageOf({ bars, clickMs }: Attempt, beat: number | null) {
  const now = beat === null ? 0 : (clickMs[beat] ?? clickMs.at(-1)!)
  const at = Math.max(
    0,
    bars.findLastIndex((bar) => bar.startMs <= now),
  )
  const first = at - (at % 2)
  return { fromMs: bars[first]!.startMs, toMs: (bars[first + 1] ?? bars[first]!).endMs }
}
