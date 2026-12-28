import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Effect, Fiber, Stream } from "effect";
import { useCallback, useEffect, useRef, useState } from "react";
import { playOrder } from "../click/clicks.js";
import { clickTrack } from "../click/engine.js";
import { PitchFeed } from "../click/live-pitch.js";
import { PitchTrace } from "../click/pitch-trace.js";
import { TakeRecorder } from "../click/recording.js";
import { MISSED_CLICK } from "../click/report.js";
import { NEW_TAKE } from "../click/take.js";
import { barsOfBeatSpan } from "../charts/score-bars.js";
import { scoreClicks, scoreOnsets, scoreRunBars, } from "../charts/score-onsets.js";
import { markTake } from "../charts/take-marks.js";
import { transcribeTake } from "../charts/take-pitch.js";
import { gradeTake } from "../charts/score-take.js";
import { partProps } from "./parts.js";
import { TakeResult } from "./take-result.js";
/** The take listens this long past the run's last bar, for a late last note. */
const TAIL_MS = 600;
/**
 * Practice over the score player: Listen counts in and clicks the selected bars
 * (else the drawn ones, else the whole score) at the score's meter and tempo,
 * hears the player, and shows the graded take. The score keeps the marks of
 * the take until the next one starts.
 */
export function ScorePractice({ score, player, bars, micId, transcribe, onTake, parts }) {
    const { state, actions } = player;
    const [attempt, setAttempt] = useState(null);
    const [grading, setGrading] = useState(false);
    const [take, setTake] = useState(NEW_TAKE);
    const [pitch, setPitch] = useState(() => new PitchFeed());
    const [result, setResult] = useState(null);
    const [notice, setNotice] = useState(null);
    const latest = useRef({ micId, transcribe, onTake });
    latest.current = { micId, transcribe, onTake };
    const report = result?.score === score ? result.report : null;
    const listen = () => {
        const track = state.track;
        if (track === null)
            return;
        actions.pause();
        const selected = state.selection === null ? (bars ?? undefined) : barsOfBeatSpan(state.selection);
        const run = { track, bars: selected, speed: state.speed };
        const clicks = scoreClicks(score, run);
        const expected = scoreOnsets(score, run);
        setResult(null);
        setTake(NEW_TAKE);
        if (clicks === undefined || expected.length === 0)
            return setNotice("These bars have no notes to play.");
        setNotice(null);
        const clickMs = Array.from(playOrder(clicks), (click) => (click.seconds - clicks.startSeconds) * 1000);
        setAttempt({ score, run, clicks, expected, bars: scoreRunBars(score, run), clickMs });
    };
    const stop = () => {
        setAttempt(null);
        setGrading(false);
        setNotice("Take stopped. Nothing was graded.");
    };
    useEffect(() => {
        if (attempt === null)
            return;
        const { score, run, clicks } = attempt;
        const recorder = new TakeRecorder();
        const feed = new PitchFeed();
        setPitch(feed);
        const runEndMs = attempt.bars.at(-1).endMs;
        let plan;
        // The take is over once the mic has passed the run's end, or at once when it cannot be graded. A failed
        // analysis sends no more blocks and leaves the stream open.
        const over = (event) => {
            if (event._tag === "MissedClick" || event._tag === "Failed")
                return true;
            const { latencyMs } = recorder.take;
            if (event._tag !== "Captured" || plan === undefined || latencyMs === null)
                return false;
            const last = plan.startFrame + ((runEndMs + latencyMs + TAIL_MS) / 1000) * plan.sampleRate;
            return event.start + event.samples.length >= last;
        };
        const grade = Effect.gen(function* () {
            feed.end();
            const heard = recorder.take;
            const recorded = recorder.finish(clicks);
            const { latencyMs, envelope, notesMs } = heard;
            if (heard.failure !== null)
                return setNotice(heard.failure);
            if (latencyMs === null || recorded === null)
                return setNotice(`${MISSED_CLICK} This take was not graded.`);
            setGrading(true);
            const pitches = score.tracks[run.track]?.isPercussion
                ? undefined
                : yield* Effect.tryPromise(() => transcribeTake(recorded, latest.current.transcribe)).pipe(Effect.tapError((error) => Effect.logWarning("The take's pitch could not be read", error)), Effect.tapError(() => Effect.sync(() => setNotice("Pitch could not be read, so this take is graded on timing only."))), Effect.orElseSucceed(() => undefined));
            const graded = gradeTake(score, run, { notesMs, latencyMs, envelope }, pitches);
            setResult({ score, report: graded });
            latest.current.onTake?.(graded, recorded);
        });
        const { micId } = latest.current;
        // One fiber hears the take and grades it: Stop ends the hearing, a new score or an unmount ends either.
        // The stream's end releases the mic.
        const attempted = Effect.runFork(clickTrack({ clicks, listen: true, ...(micId ? { micId } : {}) }).pipe(Stream.tap((event) => Effect.sync(() => {
            if (event._tag === "Started")
                plan = event.plan;
            feed.hear(event);
            setTake(recorder.hear(event));
        })), Stream.takeUntil(over), Stream.runDrain, Effect.andThen(grade), 
        // The app's `onTake`, or a bug: the player is told, and the part listens again.
        Effect.catchDefect((defect) => Effect.logError("The take failed", defect).pipe(Effect.andThen(Effect.sync(() => {
            const reason = defect instanceof Error ? defect.message : String(defect);
            setNotice(`This take failed: ${reason}. Press Listen to try again.`);
        })))), Effect.andThen(Effect.sync(() => setAttempt(null)))));
        return () => {
            Effect.runFork(Fiber.interrupt(attempted));
            feed.end();
            setGrading(false);
        };
    }, [attempt]);
    // A take belongs to the score it was started on.
    useEffect(() => () => setAttempt(null), [score]);
    // The click keeps time alone: the player stays silent while a take runs.
    useEffect(() => {
        if (attempt !== null && state.playing)
            actions.pause();
    }, [attempt, state.playing, actions]);
    useEffect(() => {
        if (report === null)
            return;
        const unmark = markTake(score, report);
        actions.redraw();
        return () => {
            unmark();
            actions.redraw();
        };
    }, [score, report, actions]);
    // Stable, so that the result, which is costly to draw, renders only for a new report.
    const loopBar = useCallback((bar) => {
        actions.stop();
        actions.clearSelection();
        actions.selectBars({ first: bar, last: bar });
        actions.setLoop(true);
        actions.play();
    }, [actions]);
    const running = attempt !== null && !grading;
    return (_jsxs("div", { ...partProps(parts, "practice"), children: [_jsx("button", { ...partProps(parts, "listen"), type: "button", "aria-pressed": running, disabled: grading || state.track === null, title: state.track === null ? "The score is still loading." : undefined, onClick: running ? stop : listen, children: grading ? "Grading…" : running ? "Stop" : "Listen" }), _jsx("p", { ...partProps(parts, "status"), role: "status", children: grading ? "Grading the take…" : running ? takeWords(take, attempt.clicks.countIn.beats) : "" }), notice !== null && (_jsx("p", { ...partProps(parts, "notice"), role: "alert", children: notice })), running && (_jsx(PitchTrace, { ...pageOf(attempt, take.beat), expected: attempt.expected, pitch: pitch, latencyMs: take.latencyMs, parts: { root: parts?.trace ?? {} } })), report !== null && _jsx(TakeResult, { score: score, report: report, onBar: loopBar, parts: parts })] }));
}
/** What the player should do now. */
function takeWords({ device, beat, latencyMs }, countIn) {
    if (device === null)
        return "Opening the microphone…";
    if (beat === null)
        return "Starting…";
    if (latencyMs === null)
        return `Count-in ${Math.min(beat, countIn - 1) + 1} of ${countIn}.`;
    return "Play.";
}
/** The trace's page: two bars of the run, turned as the click reaches them. */
function pageOf({ bars, clickMs }, beat) {
    const now = beat === null ? 0 : (clickMs[beat] ?? clickMs.at(-1));
    const at = Math.max(0, bars.findLastIndex((bar) => bar.startMs <= now));
    const first = at - (at % 2);
    return { fromMs: bars[first].startMs, toMs: (bars[first + 1] ?? bars[first]).endMs };
}
