/**
 * The page `bun run record` serves for recording the real-take test set. Load a score file, choose a track, drag on
 * the score to select bars (none selected: the whole score) and set the speed. Record plays the click at the score's
 * meter and tempo and records the mic on the click's own clock; Stop downloads `<stem>.wav` and `<stem>.json` (the
 * Sidecar below). Audio stays on this machine.
 */
import { importer, Settings, type model } from "@coderline/alphatab"
import { Effect, Fiber, Stream } from "effect"
import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { type BarSpan, barsLabel, barsOfBeatSpan } from "../../src/charts/score-bars.ts"
import { MicPicker } from "../../src/click/controls.tsx"
import { type ClickEvent, clickTrack } from "../../src/click/engine.ts"
import { Session, type SessionPlan } from "../../src/click/session.ts"
import { clickOptionsOfTimeSignature, type Subdivision } from "../../src/click/timing.ts"
import { type Mic, micsFrom } from "../../src/click/use-click-track.ts"
import { SpeedInput } from "../../src/player/speed-input.tsx"
import { TrackSelect } from "../../src/player/track-select.tsx"
import { useScorePlayer } from "../../src/player/use-score-player.ts"

/** What a take's JSON file holds. */
type Sidecar = {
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
  readonly click: {
    readonly bpm: number
    readonly beatsPerBar: number
    readonly subdivision: Subdivision
    /** Clicks in the count-in; click `countInBeats` is the run's first beat. */
    readonly countInBeats: number
    /** The AudioContext frame of every click that sounded, the count-in's first being 0. */
    readonly clickFrames: ReadonlyArray<number>
  }
  /** `startFrame` is the AudioContext frame of the WAV's first sample, on the clicks' clock. */
  readonly audio: { readonly file: string; readonly sampleRate: number; readonly startFrame: number }
  readonly latency: { readonly measuredMs: number | null; readonly reportedMs: number | null }
  readonly device: string | null
  readonly dropouts: number
  /** The kit's own note starts for this take (Note events), to compare later versions against. */
  readonly notesMs: ReadonlyArray<number>
  readonly userAgent: string
}

type Loaded = { readonly file: string; readonly sha256: string; readonly score: model.Score }

/** What the page knows when Record is pressed; the rest of the sidecar comes from the run. */
type Setup = Pick<Sidecar, "score" | "track" | "bars" | "speed" | "tempo" | "userAgent"> & {
  readonly click: Omit<Sidecar["click"], "countInBeats" | "clickFrames">
}

/** What a running take has gathered from the engine's events. */
type Gathered = {
  plan: SessionPlan | null
  blocks: Array<{ readonly start: number; readonly samples: Float32Array }>
  measuredMs: number | null
  reportedMs: number | null
  device: string | null
  dropouts: number
  notesMs: Array<number>
  failure: string | null
  /** The click sounding now, the count-in's first being 0. */
  beat: number | null
  missedClick: boolean
}

function Recorder() {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  return (
    <main style={{ fontFamily: "system-ui", maxWidth: 1100, margin: "0 auto", padding: 16 }}>
      <h1 style={{ fontSize: 20 }}>Record a test take</h1>
      <p style={{ color: "#555", fontSize: 14 }}>
        Load a score, pick the track, drag on the score to select bars, set the speed, write what you will play (or
        played), then Record. Stop downloads a WAV and a JSON file. Nothing leaves this machine.
      </p>
      <input
        type="file"
        accept=".gp,.gp3,.gp4,.gp5,.gpx,.xml,.musicxml,.mxl,.tex,.atex"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file !== undefined) void load(file).then(setLoaded, (error) => alert(String(error)))
        }}
      />
      {loaded !== null && <Take key={loaded.sha256} loaded={loaded} />}
    </main>
  )
}

function Take({ loaded }: { loaded: Loaded }) {
  // A stable object: the player rebuilds when its source changes.
  const [source] = useState(() => ({ score: loaded.score }))
  const { host, keyRoot, state, actions } = useScorePlayer({ source })
  const [verdict, setVerdict] = useState("")
  const [micId, setMicId] = useState<string | null>(null)
  const [mics, setMics] = useState<ReadonlyArray<Mic>>([])
  const [recording, setRecording] = useState<{
    readonly fiber: Fiber.Fiber<void>
    readonly gathered: Gathered
    readonly setup: Setup
  } | null>(null)
  const [status, setStatus] = useState("")

  useEffect(() => {
    void navigator.mediaDevices?.enumerateDevices().then((all) => setMics(micsFrom(all)))
  }, [recording])

  const bars: BarSpan = state.selection
    ? barsOfBeatSpan(state.selection)
    : { first: 0, last: loaded.score.masterBars.length - 1 }
  const first = loaded.score.masterBars[bars.first]
  const meter =
    first === undefined
      ? null
      : { numerator: first.timeSignatureNumerator, denominator: first.timeSignatureDenominator }
  const later = loaded.score.masterBars.slice(bars.first + 1, bars.last + 1)
  const tempoChanges = later.some((bar) => bar.tempoAutomations.length > 0)
  const meterChanges = later.some(
    (bar) => bar.timeSignatureNumerator !== meter?.numerator || bar.timeSignatureDenominator !== meter.denominator,
  )

  const start = () => {
    if (state.tempo === null || meter === null || state.track === null) return
    const { beatsPerBar, subdivision } = clickOptionsOfTimeSignature(meter)
    // A click lasts this many quarter notes: a written beat, or a dotted beat in a compound meter.
    const clickQuarters = (4 / meter.denominator) * (subdivision === 3 ? 3 : 1)
    const bpm = state.tempo / clickQuarters
    const gathered: Gathered = {
      plan: null,
      blocks: [],
      measuredMs: null,
      reportedMs: null,
      device: null,
      dropouts: 0,
      notesMs: [],
      failure: null,
      beat: null,
      missedClick: false,
    }
    const fiber = Effect.runFork(
      Stream.runForEach(clickTrack({ bpm, beatsPerBar, listen: true, ...(micId === null ? {} : { micId }) }), (event) =>
        Effect.sync(() => {
          gather(gathered, event)
          if (SHOWN.has(event._tag)) setStatus(liveLine(gathered))
        }),
      ),
    )
    setRecording({
      fiber,
      gathered,
      setup: {
        score: { file: loaded.file, sha256: loaded.sha256, title: loaded.score.title },
        track: state.track,
        bars,
        speed: state.speed,
        tempo: state.tempo,
        click: { bpm, beatsPerBar, subdivision },
        userAgent: navigator.userAgent,
      },
    })
    setStatus(`Starting ${barsLabel(bars)} at ${bpm.toFixed(1)} clicks a minute, ${beatsPerBar} a bar…`)
  }

  const stop = async () => {
    if (recording === null) return
    await Effect.runPromise(Fiber.interrupt(recording.fiber))
    const { gathered, setup } = recording
    setRecording(null)
    if (gathered.failure !== null) return setStatus(`Failed: ${gathered.failure}`)
    if (gathered.plan === null || gathered.blocks.length === 0) return setStatus("Nothing was recorded.")
    const { wav, startFrame } = wavOf(gathered.blocks, gathered.plan.sampleRate)
    const stem = `${slug(loaded.file)}-bars${setup.bars.first + 1}-${setup.bars.last + 1}-${stamp()}`
    const sidecar: Sidecar = {
      ...setup,
      format: "gigbag-take/2",
      // Read at Stop, so the verdict can be written after playing.
      verdict,
      recordedAt: new Date().toISOString(),
      click: {
        ...setup.click,
        countInBeats: gathered.plan.countInBeats,
        clickFrames: clickFramesOf(gathered.plan, gathered.beat ?? -1),
      },
      audio: { file: `${stem}.wav`, sampleRate: gathered.plan.sampleRate, startFrame },
      latency: { measuredMs: gathered.measuredMs, reportedMs: gathered.reportedMs },
      device: gathered.device,
      dropouts: gathered.dropouts,
      notesMs: gathered.notesMs,
    }
    download(`${stem}.wav`, wav)
    download(`${stem}.json`, new Blob([JSON.stringify(sidecar, null, 2)], { type: "application/json" }))
    setStatus(
      `Saved ${stem}: ${Math.round((gathered.blocks.length * 1024) / gathered.plan.sampleRate)} s, ` +
        `latency ${gathered.measuredMs === null ? "not measured (no click heard: use speakers, not headphones)" : `${gathered.measuredMs.toFixed(1)} ms`}, ` +
        `${gathered.notesMs.length} notes heard, ${gathered.dropouts} dropouts.`,
    )
  }

  return (
    <div ref={keyRoot}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", margin: "12px 0" }}>
        <TrackSelect
          tracks={state.tracks}
          track={state.track ?? 0}
          onTrack={actions.setTrack}
          disabled={recording !== null}
        />
        <label>
          Speed <SpeedInput speed={state.speed} onSpeed={actions.setSpeed} />
        </label>
        <MicPicker mics={mics} micId={micId} onMic={setMicId} />
        <span>
          {barsLabel(bars)} · {meter ? `${meter.numerator}/${meter.denominator}` : "?"} ·{" "}
          {state.tempo === null ? "?" : `♩ = ${state.tempo}`}
        </span>
      </div>
      {(tempoChanges || meterChanges) && (
        <p style={{ color: "#b45309" }}>
          The {tempoChanges ? "tempo" : "meter"} changes inside these bars, and the click keeps the first bar's tempo
          and meter. Select bars without a change.
        </p>
      )}
      <textarea
        placeholder="Verdict: e.g. 'clean, bars 1-4' or 'rushed the 16ths in bar 3, wrong note bar 5 beat 2'"
        value={verdict}
        onChange={(event) => setVerdict(event.target.value)}
        rows={2}
        style={{ width: "100%" }}
      />
      <div style={{ display: "flex", gap: 12, alignItems: "center", margin: "8px 0" }}>
        {recording === null ? (
          <button type="button" onClick={start} disabled={state.tempo === null}>
            ● Record
          </button>
        ) : (
          <button type="button" onClick={() => void stop()}>
            ■ Stop and download
          </button>
        )}
        <span>{status}</span>
      </div>
      <div ref={host} />
    </div>
  )
}

/** Folds one engine event into what the take has gathered. */
function gather(gathered: Gathered, event: ClickEvent) {
  switch (event._tag) {
    case "Started":
      gathered.plan = event.plan
      return
    case "Captured":
      // The engine shares the block with its analysis: keep a copy.
      gathered.blocks.push({ start: event.start, samples: event.samples.slice() })
      return
    case "Listening":
      gathered.device = event.device
      gathered.reportedMs = event.reportedLatencyMs
      return
    case "MeasuredLatency":
      gathered.measuredMs = event.latencyMs
      return
    case "Note":
      gathered.notesMs.push(event.atMs)
      return
    case "Dropout":
      gathered.dropouts++
      return
    case "Failed":
      gathered.failure = event.reason
      return
    case "Beat":
      gathered.beat = event.beat
      return
    case "MissedClick":
      gathered.missedClick = true
      return
    case "Level":
      return
  }
}

/** The frames of clicks 0 to `last`, on the plan's clock. */
const clickFramesOf = (plan: SessionPlan, last: number): ReadonlyArray<number> =>
  Array.from({ length: last + 1 }, (_, beat) => Session.clickFrame(plan, beat))

/** The events that change the live status line. */
const SHOWN: ReadonlySet<ClickEvent["_tag"]> = new Set(["Beat", "MeasuredLatency", "MissedClick", "Failed"])

/** The status while recording: where the count-in is, and whether the latency was measured. */
function liveLine({ plan, beat, measuredMs, missedClick, failure }: Gathered): string {
  if (failure !== null) return `Failed: ${failure}. Press Stop.`
  if (plan === null || beat === null) return "Starting…"
  if (beat < plan.countInBeats) return `Count-in ${beat + 1} of ${plan.countInBeats}`
  const latency =
    measuredMs !== null
      ? `latency ${measuredMs.toFixed(1)} ms`
      : missedClick
        ? "LATENCY NOT MEASURED: the mic did not hear the click. Use speakers, not headphones, and turn the click up."
        : "measuring latency…"
  return `Play! · ${latency}`
}

/** The blocks as one 16-bit mono WAV from the first block's frame; a gap (a dropout) is silence. */
function wavOf(blocks: ReadonlyArray<{ start: number; samples: Float32Array }>, sampleRate: number) {
  const startFrame = blocks[0]!.start
  const last = blocks.at(-1)!
  const frames = last.start + last.samples.length - startFrame
  const pcm = new Int16Array(frames)
  for (const block of blocks)
    block.samples.forEach((sample, i) => {
      pcm[block.start - startFrame + i] = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)))
    })
  const header = new DataView(new ArrayBuffer(44))
  const text = (at: number, s: string) =>
    new TextEncoder().encode(s).forEach((byte, i) => header.setUint8(at + i, byte))
  text(0, "RIFF")
  header.setUint32(4, 36 + pcm.byteLength, true)
  text(8, "WAVE")
  text(12, "fmt ")
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true)
  header.setUint16(22, 1, true)
  header.setUint32(24, sampleRate, true)
  header.setUint32(28, sampleRate * 2, true)
  header.setUint16(32, 2, true)
  header.setUint16(34, 16, true)
  text(36, "data")
  header.setUint32(40, pcm.byteLength, true)
  return { wav: new Blob([header, pcm], { type: "audio/wav" }), startFrame }
}

async function load(file: File): Promise<Loaded> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
  const sha256 = [...digest].map((b) => b.toString(16).padStart(2, "0")).join("")
  return { file: file.name, sha256, score: importer.ScoreLoader.loadScoreFromBytes(bytes, new Settings()) }
}

function download(name: string, blob: Blob) {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}

const slug = (name: string) =>
  name
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .toLowerCase()
const stamp = () => new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)

createRoot(document.getElementById("root")!).render(<Recorder />)
