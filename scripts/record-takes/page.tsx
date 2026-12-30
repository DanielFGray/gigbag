/**
 * The page `bun run record` serves for recording the real-take test set, on this machine or a phone. Choose a
 * score from the computer's list or a file on the device, choose a track, tap the first and last bar (a mouse can
 * also drag; no selection: the whole score) and set the speed. Record plays the score's click (`scoreClicks`: its
 * meters and tempo map) and records the mic on the click's own clock; Stop uploads the audio, the Sidecar below and
 * the score file to the serving computer (`uploadTake`), and offers the audio and sidecar as downloads.
 */
import { importer, Settings, type model } from "@coderline/alphatab"
import { Effect, Fiber, Stream } from "effect"
import { useCallback, useEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import { type BarSpan, barsLabel, barsOfBeatSpan } from "../../src/charts/score-bars.ts"
import { scoreClicks } from "../../src/charts/score-onsets.ts"
import type { Clicks } from "../../src/click/clicks.ts"
import { MicPicker } from "../../src/click/controls.tsx"
import { clickTrack } from "../../src/click/engine.ts"
import { type RecordedTake, TakeRecorder } from "../../src/click/recording.ts"
import { takeStatus } from "../../src/click/report.ts"
import { NEW_TAKE, type Take } from "../../src/click/take.ts"
import { uploadTake } from "../../src/click/take-upload.ts"
import { type Mic, micsFrom } from "../../src/click/use-click-track.ts"
import { SpeedInput } from "../../src/player/speed-input.tsx"
import { TrackSelect } from "../../src/player/track-select.tsx"
import { useScorePlayer } from "../../src/player/use-score-player.ts"
import { ZoomControl } from "../../src/player/zoom-control.tsx"
import { SCORE_ACCEPT, type ScoreEntry } from "./score-files.ts"

/** What a take's JSON file holds. */
type Sidecar = Omit<RecordedTake, "audio" | "sampleRate" | "audioStartFrame"> & {
  readonly format: "gigbag-take/2"
  readonly recordedAt: string
  /** The player's own account of the take: what was played well or badly, and where. */
  readonly verdict: string
  readonly score: { readonly file: string; readonly sha256: string; readonly title: string }
  readonly track: number
  /** Master bars from 0, as in `scoreOnsets`. */
  readonly bars: BarSpan
  readonly speed: number
  /** Quarter notes a minute where the run starts, at `speed`. */
  readonly tempo: number
  /** `startFrame` is the AudioContext frame of the WAV's first sample, on the clicks' clock. */
  readonly audio: { readonly file: string; readonly sampleRate: number; readonly startFrame: number }
  readonly userAgent: string
}

type Loaded = {
  readonly file: File
  readonly sha256: string
  readonly score: model.Score
  /** The listed entry it came from, or null when it was chosen from the device. */
  readonly listed: ScoreEntry | null
  /** Which of the player's choices this is: each one starts the score afresh. */
  readonly choice: number
}

/** A take in progress. */
type Running = {
  readonly fiber: Fiber.Fiber<void>
  readonly recorder: TakeRecorder
  readonly clicks: Clicks
  /** What the page knows when Record is pressed. */
  readonly known: Pick<Sidecar, "score" | "track" | "bars" | "speed" | "tempo" | "userAgent">
}

/** A finished take, held until the next one starts. */
type Finished = {
  readonly stem: string
  readonly audio: Blob
  readonly sidecar: Sidecar
  readonly summary: string
}

/** What leaving the score would cost: the take being recorded, or one that is neither uploaded nor downloaded. */
type AtRisk = "recording" | "unsaved" | null

type TakeHalf = "audio" | "sidecar"

/** A finished take and what has happened to it. */
type Held = {
  readonly take: Finished
  readonly upload: Upload
  /** Which of the take's two files were downloaded: it is off the page only with both. */
  readonly downloaded: ReadonlySet<TakeHalf>
}

/** Where a finished take's upload stands: `failed` says why it is not on the computer. */
type Upload = { readonly state: "sending" | "saved" } | { readonly state: "failed"; readonly reason: string }

function Recorder() {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [atRisk, setAtRisk] = useState<AtRisk>(null)
  const [scores, setScores] = useState<ReadonlyArray<ScoreEntry>>([])
  const [scoresError, setScoresError] = useState<string | null>(null)
  const atRiskRef = useRef<AtRisk>(null)
  const choice = useRef(0)

  useEffect(() => {
    let cancelled = false
    void fetch("/scores")
      .then(async (response) => {
        if (!response.ok) throw new Error(`The server answered ${response.status}.`)
        const list = (await response.json()) as Array<ScoreEntry>
        if (!cancelled) setScores(list)
      })
      .catch(() => {
        if (!cancelled)
          setScoresError("The computer's score list could not be loaded. Choose a score file from this device.")
      })
    return () => {
      cancelled = true
    }
  }, [])

  // The browser asks before a reload or a swipe back would lose a take.
  useEffect(() => {
    if (atRisk === null) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    addEventListener("beforeunload", ask)
    return () => removeEventListener("beforeunload", ask)
  }, [atRisk])

  // The ref lets an answer that arrives later see what is at risk by then.
  const reportAtRisk = useCallback((risk: AtRisk) => {
    atRiskRef.current = risk
    setAtRisk(risk)
  }, [])

  // Loads a chosen file, then applies it only if it is still the latest choice and nothing would be lost.
  const apply = async (file: File, listed: ScoreEntry | null, token: number) => {
    let next: Omit<Loaded, "choice">
    try {
      next = await load(file, listed)
    } catch (error) {
      if (token !== choice.current) return
      const why = error instanceof Error ? error.message : String(error)
      setFailure(`${file.name} could not be read as a score. ${why}. Choose another copy or a different file.`)
      return
    }
    if (token !== choice.current) return
    const risk = atRiskRef.current
    if (risk === "recording") return
    if (risk === "unsaved" && !confirm("The last take is not saved yet. Drop it?")) return
    setFailure(null)
    setLoaded({ ...next, choice: token })
  }

  const chooseListed = async (entry: ScoreEntry) => {
    if (atRiskRef.current === "recording") return
    const token = ++choice.current
    setFailure(null)
    const response = await fetch(`/scores/${entry.id}`).catch(() => null)
    if (token !== choice.current) return
    if (response === null || !response.ok) return setFailure(`${entry.name} could not be read from the computer.`)
    const blob = await response.blob().catch(() => null)
    if (token !== choice.current) return
    if (blob === null) return setFailure(`${entry.name} could not be read from the computer.`)
    void apply(new File([blob], entry.name), entry, token)
  }

  return (
    <main>
      <h1>Record a take</h1>
      {scoresError !== null && (
        <p role="alert" data-test="scores-error">
          {scoresError}
        </p>
      )}
      {scores.length > 0 && (
        <section className="scores">
          <h2>Scores on the computer</h2>
          <ul>
            {scores.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  aria-pressed={loaded?.listed?.id === entry.id}
                  disabled={atRisk === "recording"}
                  onClick={() => void chooseListed(entry)}
                >
                  {entry.label}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <label>
        Or choose a score file from this device
        <input
          type="file"
          accept={SCORE_ACCEPT}
          disabled={atRisk === "recording"}
          onChange={(event) => {
            const input = event.currentTarget
            const file = input.files?.[0]
            if (file === undefined) return
            input.value = ""
            void apply(file, null, ++choice.current)
          }}
        />
      </label>
      {failure !== null && <p role="alert">{failure}</p>}
      {loaded !== null && <Recording key={loaded.choice} loaded={loaded} onAtRisk={reportAtRisk} />}
    </main>
  )
}

function Recording({ loaded, onAtRisk }: { loaded: Loaded; onAtRisk: (atRisk: AtRisk) => void }) {
  // A stable object: the player rebuilds when its source changes.
  const [source] = useState(() => ({ score: loaded.score }))
  const { host, keyRoot, state, actions } = useScorePlayer({ source, selectByTap: true })
  const [verdict, setVerdict] = useState("")
  const [micId, setMicId] = useState<string | null>(null)
  const [mics, setMics] = useState<ReadonlyArray<Mic>>([])
  const [running, setRunning] = useState<Running | null>(null)
  const [stopping, setStopping] = useState(false)
  const [heard, setHeard] = useState<Take>(NEW_TAKE)
  const [held, setHeld] = useState<Held | null>(null)
  const [message, setMessage] = useState("")

  useEffect(() => {
    void navigator.mediaDevices?.enumerateDevices().then((all) => setMics(micsFrom(all)))
  }, [running])

  // Bring a chosen score into view once its first part is drawn, so a phone does not stop at the score list above it.
  useEffect(() => {
    if (state.drawn) keyRoot.current?.scrollIntoView({ block: "start" })
  }, [state.drawn])

  const bars: BarSpan = state.selection
    ? barsOfBeatSpan(state.selection)
    : { first: 0, last: loaded.score.masterBars.length - 1 }
  const first = loaded.score.masterBars[bars.first]
  const meter = first === undefined ? "?" : `${first.timeSignatureNumerator}/${first.timeSignatureDenominator}`
  // The take that would be lost: neither on the computer nor downloaded.
  const unsaved = held !== null && held.upload.state !== "saved" && held.downloaded.size < 2
  const atRisk: AtRisk = running !== null ? "recording" : unsaved ? "unsaved" : null
  useEffect(() => onAtRisk(atRisk), [atRisk, onAtRisk])

  const start = () => {
    if (state.tempo === null || state.track === null) return
    if (unsaved && !confirm("The last take is not saved yet. Record over it?")) return
    const clicks = scoreClicks(loaded.score, { track: state.track, bars, speed: state.speed })
    if (clicks === undefined) return setMessage(`${barsLabel(bars)} never plays.`)
    const recorder = new TakeRecorder()
    setHeld(null)
    setHeard(NEW_TAKE)
    const fiber = Effect.runFork(
      Stream.runForEach(clickTrack({ clicks, listen: true, ...(micId === null ? {} : { micId }) }), (event) =>
        Effect.sync(() => setHeard(recorder.hear(event))),
      ),
    )
    setRunning({
      fiber,
      recorder,
      clicks,
      known: {
        score: { file: loaded.file.name, sha256: loaded.sha256, title: loaded.score.title },
        track: state.track,
        bars,
        speed: state.speed,
        tempo: state.tempo,
        userAgent: navigator.userAgent,
      },
    })
  }

  // An upload can answer after the next take replaced its own: what happens to a take changes that take only.
  const update = (take: Finished, change: (held: Held) => Partial<Held>) =>
    setHeld((held) => (held?.take === take ? { ...held, ...change(held) } : held))

  const send = async (take: Finished) => {
    const { stem, audio, sidecar } = take
    update(take, () => ({ upload: { state: "sending" } }))
    const next = await Effect.runPromise(
      uploadTake("/takes", { name: stem, audio, report: sidecar, score: loaded.file }).pipe(
        Effect.match({
          onSuccess: (): Upload => ({ state: "saved" }),
          onFailure: (error): Upload => ({ state: "failed", reason: error.message }),
        }),
      ),
    )
    update(take, () => ({ upload: next }))
  }

  const stop = async () => {
    if (running === null) return
    setStopping(true)
    await Effect.runPromise(Fiber.interrupt(running.fiber))
    const { recorder, clicks, known } = running
    setRunning(null)
    setStopping(false)
    if (recorder.take.failure !== null) return setMessage(recorder.take.failure)
    const take = recorder.finish(clicks)
    if (take === null) return setMessage("Nothing was recorded. Press Record, and wait for the count-in.")
    setMessage("")
    const stem = `${slug(loaded.file.name)}-bars${known.bars.first + 1}-${known.bars.last + 1}-${stamp()}`
    const { audio, sampleRate, audioStartFrame, ...facts } = take
    const sidecar: Sidecar = {
      ...known,
      ...facts,
      format: "gigbag-take/2",
      // Read at Stop, so the verdict can be written after playing.
      verdict,
      recordedAt: new Date().toISOString(),
      audio: { file: `${stem}.wav`, sampleRate, startFrame: audioStartFrame },
    }
    const { measuredMs } = take.latency
    const latency =
      measuredMs === null ? "LATENCY NOT MEASURED, record it again" : `latency ${measuredMs.toFixed(1)} ms`
    const next: Finished = {
      stem,
      audio,
      sidecar,
      summary: `${latency} · ${take.notesMs.length} notes heard · ${take.dropouts} dropouts`,
    }
    setHeld({ take: next, upload: { state: "sending" }, downloaded: new Set() })
    await send(next)
  }

  const status = running !== null ? liveLine(heard, running.clicks) : held ? finishedLine(held) : message

  return (
    <div ref={keyRoot}>
      <p className="chosen" data-test="chosen">
        Score: {loaded.listed?.label ?? loaded.file.name}
      </p>
      <div className="row">
        {state.tracks.length > 1 && (
          <TrackSelect
            tracks={state.tracks}
            track={state.track ?? 0}
            onTrack={actions.setTrack}
            disabled={running !== null}
          />
        )}
        <SpeedInput speed={state.speed} onSpeed={actions.setSpeed} />
        <ZoomControl zoom={state.zoom} onZoom={actions.setZoom} />
        <MicPicker mics={mics} micId={micId} onMic={setMicId} />
      </div>
      <p>Tap the first bar, then the last. Play through the phone's speaker, not headphones.</p>
      <div className="row">
        <strong data-test="passage">
          {barsLabel(bars)} · {meter} · {state.tempo === null ? "?" : `♩ = ${state.tempo}`}
        </strong>
        {state.selection !== null && running === null && (
          <button type="button" onClick={actions.clearSelection}>
            Whole score
          </button>
        )}
      </div>
      <textarea
        aria-label="Verdict"
        placeholder="Verdict, written before Stop: e.g. 'clean' or 'rushed bar 3, wrong note bar 5'"
        value={verdict}
        onChange={(event) => setVerdict(event.target.value)}
        rows={2}
      />
      <div ref={host} />
      <footer>
        <p role="status" data-test="status">
          {status}
        </p>
        <div className="row">
          {running === null ? (
            <button type="button" className="main" onClick={start} disabled={state.tempo === null}>
              ● Record
            </button>
          ) : (
            <button type="button" className="main" onClick={() => void stop()} disabled={stopping}>
              ■ Stop and save
            </button>
          )}
          {held?.upload.state === "failed" && (
            <button type="button" onClick={() => void send(held.take)}>
              Upload again
            </button>
          )}
          {held !== null && (
            <Downloads
              take={held.take}
              onDownload={(half) =>
                update(held.take, ({ downloaded }) => ({ downloaded: new Set(downloaded).add(half) }))
              }
            />
          )}
        </div>
      </footer>
    </div>
  )
}

/** The take's two files, as links the player taps: a phone browser may block a download nothing asked for. */
function Downloads({ take, onDownload }: { take: Finished; onDownload: (half: TakeHalf) => void }) {
  const [urls, setUrls] = useState<{ audio: string; sidecar: string } | null>(null)
  useEffect(() => {
    const next = {
      audio: URL.createObjectURL(take.audio),
      sidecar: URL.createObjectURL(new Blob([JSON.stringify(take.sidecar, null, 2)], { type: "application/json" })),
    }
    setUrls(next)
    return () => {
      URL.revokeObjectURL(next.audio)
      URL.revokeObjectURL(next.sidecar)
    }
  }, [take])
  if (urls === null) return null
  return (
    <>
      <a href={urls.audio} download={`${take.stem}.wav`} onClick={() => onDownload("audio")}>
        Download audio
      </a>
      <a href={urls.sidecar} download={`${take.stem}.json`} onClick={() => onDownload("sidecar")}>
        Download details
      </a>
    </>
  )
}

/** The status while recording. */
function liveLine(take: Take, clicks: Clicks): string {
  const line = takeStatus(take, true, clicks.countIn.beatsPerBar)
  return take.missedClick && take.failure === null ? `LATENCY NOT MEASURED. ${line}` : line
}

function finishedLine({ take: { stem, summary }, upload }: Held): string {
  switch (upload.state) {
    case "sending":
      return `Saving ${stem}…`
    case "saved":
      return `Saved on the computer: ${stem} · ${summary}`
    case "failed":
      return `Not saved on the computer. ${upload.reason} Try "Upload again", or download both files. The take: ${summary}`
  }
}

async function load(file: File, listed: ScoreEntry | null): Promise<Omit<Loaded, "choice">> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
  const sha256 = [...digest].map((b) => b.toString(16).padStart(2, "0")).join("")
  return { file, sha256, score: importer.ScoreLoader.loadScoreFromBytes(bytes, new Settings()), listed }
}

const slug = (name: string) =>
  name
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .toLowerCase()
const stamp = () => new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)

// Controls are at least 44 px high, so a finger can hit them; 16 px text keeps a phone from zooming into a field.
const STYLE = `
  body { margin: 0; font-family: system-ui; font-size: 16px; }
  main { max-width: 1100px; margin: 0 auto; padding: 12px; }
  h1 { font-size: 20px; margin: 0 0 12px; }
  h2 { font-size: 16px; margin: 0 0 8px; }
  input, select, button, textarea, a[download] { font: inherit; min-height: 44px; }
  input[type="number"] { width: 5em; }
  input, select { max-width: 100%; }
  textarea { width: 100%; box-sizing: border-box; }
  button, a[download] { padding: 0 16px; touch-action: manipulation; }
  a[download] { display: inline-flex; align-items: center; }
  body { user-select: none; }
  textarea, [role="status"] { user-select: text; }
  /* alphaTab draws the selected bars as boxes with no colour of their own. */
  .at-selection div { background: #4c7dff33; }
  .row, .row > div, label { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .row { margin-bottom: 8px; }
  footer .row { margin-bottom: 0; }
  footer { position: sticky; bottom: 0; background: Canvas; border-top: 1px solid #8888; padding: 8px 0; z-index: 1001; }
  footer p { margin: 0 0 8px; min-height: 1.4em; }
  button.main { flex: 1; min-height: 56px; font-weight: 600; }
  .scores { margin-bottom: 12px; }
  .scores ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; max-height: 200px; overflow-y: auto; }
  .scores button { box-sizing: border-box; width: 100%; text-align: left; overflow-wrap: anywhere; }
  .scores button[aria-pressed="true"] { box-shadow: inset 0 0 0 2px #4c7dff; background: #4c7dff1f; font-weight: 600; }
  p.chosen { margin: 0 0 8px; overflow-wrap: anywhere; }
`
document.head.append(Object.assign(document.createElement("style"), { textContent: STYLE }))
createRoot(document.getElementById("root")!).render(<Recorder />)
