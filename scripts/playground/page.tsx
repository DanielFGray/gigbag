import { useRef, useState } from "react"
import { Effect, Fiber, Stream } from "effect"
import { createRoot } from "react-dom/client"
import { NotationEditor, type PadPlacement } from "../../src/editor/notation-editor.tsx"
import { openScore, saveScore, type OpenScore } from "../../src/editor/score-io.ts"
import type { EditorTake } from "../../src/editor/take-store.ts"
import type { BarSpan } from "../../src/charts/score-bars.ts"
import { scoreClicks } from "../../src/charts/score-onsets.ts"
import { clickTrack } from "../../src/click/engine.ts"
import { TakeRecorder } from "../../src/click/recording.ts"

/** A riff and a groove to start on, eight bars each so that the page scrolls on a phone. */
const SAMPLE = String.raw`\tempo 100
\track "Guitar" \staff {tabs} \tuning e4 b3 g3 d3 a2 e2 \ts 4 4
:8 0.6 3.6 5.6 5.6 3.5 5.5 (0.3 2.4).4 | :8 7.3 5.3 7.3 5.3 5.4 7.4 5.4 5.4 | :4 3.6 5.6 7.6 r | r.1 |
r.1 | r.1 | r.1 | r.1
\track "Drums" \instrument percussion \articulation defaults \ts 4 4
(kickhit hihatclosed).8 hihatclosed.8 (snarehit hihatclosed).8 hihatclosed.8 (kickhit hihatclosed).8 hihatclosed.8 (snarehit hihatclosed).8 hihatclosed.8 |
r.4 r.4 r.4 r.4 | r.1 | r.1 | r.1 | r.1 | r.1 | r.1`

/** The bars the playground records over: the first two the sample leaves empty. */
const TAKE_BARS: BarSpan = { first: 4, last: 5 }

interface Loaded extends OpenScore {
  readonly name: string
}

const sample = (): Loaded => ({
  ...openScore("sample.alphatex", new TextEncoder().encode(SAMPLE)),
  name: "sample.alphatex",
})

const CSS = `
  body { font: 15px system-ui, sans-serif; color: #1f2328; background: #fbfaf7; margin: 0 }
  main { display: flex; flex-direction: column; min-height: 100dvh; padding: 0 4px; max-width: 960px; margin: 0 auto }
  header { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px 4px }
  [data-part=root] { display: flex; flex-direction: column; flex: 1 }
  [data-part=toolbar] { display: flex; flex-wrap: wrap; gap: 4px; padding: 0 4px }
  button, select { font: inherit; border: 1px solid #d8d4cc; border-radius: 6px; background: #fff; color: inherit; cursor: pointer }
  [data-part=button] { min-height: 36px; padding: 0 10px; font-size: 13px }
  button:disabled, button[aria-disabled=true] { opacity: 0.4 }
  [data-part=frame] { flex: 1; outline: none; background: #fff; border: 1px solid #d8d4cc; border-radius: 8px }
  [data-part=frame]:focus-visible { box-shadow: 0 0 0 3px #2f5d5055 }
  [data-part=column] { background: #2f5d5014; border-radius: 6px }
  [data-part=cursor] { border: 2px solid #c2410c; border-radius: 4px; box-sizing: border-box; background: #c2410c18 }
  [data-part=target] { border: 2px dashed #2f5d50; border-radius: 4px; box-sizing: border-box; background: #2f5d5030 }
  [data-part=pad] { display: flex; flex-direction: column; gap: 6px; padding: 6px; box-sizing: border-box; border: 1px solid #b8b2a7; border-radius: 10px; box-shadow: 0 4px 16px #0002 }
  [data-part=key] { font-size: 12px; padding: 0; overflow: hidden }
  [data-part=key][data-pressed=true] { background: #2f5d50; color: #fff }
  [data-part=status] { margin: 6px 4px; font-size: 13px; color: #57534e; font-variant-numeric: tabular-nums }
  [data-part=hint], [data-part=warnings] { margin: 4px; font-size: 13px; color: #9a3412 }
  [data-part=warnings] { padding-left: 20px }
  footer { padding: 4px; font-size: 12px; color: #57534e }
  [data-part=review] input { font: inherit; min-height: 44px; box-sizing: border-box; border: 1px solid #d8d4cc; border-radius: 6px; padding: 0 6px }
  [data-part=review] { margin: 4px 0; padding: 8px; background: #fff; border: 1px solid #d8d4cc; border-radius: 8px }
  [data-part=review-bar] { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 4px 0 }
  [data-part=review-button], [data-part=review] select { min-height: 44px; min-width: 44px; padding: 0 10px }
  [data-part=review-audio] { width: 100% }
  [data-part=review-status] { margin: 4px 0; font-size: 13px; color: #57534e }
  [data-part=review-flags] { margin: 4px 0; padding: 0; list-style: none; font-size: 13px; color: #9a3412 }
  [data-part=review-flags] li { margin: 4px 0 }
  [data-part=selected] { border: 2px solid #c2410c; border-radius: 4px; box-sizing: border-box }
  [data-part=playing] { background: #2f5d5055; border-radius: 4px }
  [data-part=unsure] { border-bottom: 4px dotted #b45309; box-sizing: border-box; background: #f59e0b1f }
  /* Where there is room, the take under review sits beside the score. */
  @media (min-width: 1100px) {
    main:has([data-part=review]) { max-width: 1400px }
    [data-part=root]:has([data-part=review]) { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); grid-auto-rows: min-content; align-items: start; column-gap: 12px }
    [data-part=root]:has([data-part=review]) > :not([data-part=review], [data-part=frame]) { grid-column: 1 / -1 }
  }
`

function Page() {
  const [loaded, setLoaded] = useState(sample)
  const [track, setTrack] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  /** The edits by where the pad was, which is what an app would count. */
  const [edits, setEdits] = useState<Record<PadPlacement, number>>({ note: 0, dock: 0 })
  const [recorded, setRecorded] = useState<EditorTake | null>(null)
  /** Clicks heard so far in the take being recorded, the count-in's included; null when not recording. */
  const [click, setClick] = useState<number | null>(null)
  const stopRef = useRef<(() => Promise<void>) | null>(null)

  const record = (bars: BarSpan) => {
    if (stopRef.current !== null) return
    const clicks = scoreClicks(loaded.score, { track, bars, speed: 1 })
    if (clicks === undefined) return setProblem("These bars never play.")
    const recorder = new TakeRecorder()
    const fiber = Effect.runFork(
      Stream.runForEach(clickTrack({ clicks, listen: true }), (event) =>
        Effect.sync(() => {
          const { beat } = recorder.hear(event)
          setClick(beat === null ? 0 : beat + 1)
        }),
      ),
    )
    setClick(0)
    setProblem(null)
    stopRef.current = async () => {
      stopRef.current = null
      await Effect.runPromise(Fiber.interrupt(fiber))
      setClick(null)
      const take = recorder.finish(clicks)
      if (take === null) setProblem(recorder.take.failure ?? "Nothing was recorded. Wait for the count-in.")
      else setRecorded({ recorded: take, track, bars })
    }
  }

  const open = async (file: File) => {
    try {
      setLoaded({ ...openScore(file.name, new Uint8Array(await file.arrayBuffer())), name: file.name })
      setTrack(0)
      setProblem(null)
    } catch (error) {
      console.error(error)
      setProblem(`${file.name} could not be read as a score.`)
    }
  }

  const save = () => {
    const saved = saveScore(loaded.score, loaded.format, loaded.name)
    const url = URL.createObjectURL(new Blob([saved.bytes]))
    const link = Object.assign(document.createElement("a"), { href: url, download: saved.name })
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <main>
      <style>{CSS}</style>
      <header>
        <input
          type="file"
          aria-label="Open a score"
          accept=".gp,.gp3,.gp4,.gp5,.gpx,.xml,.musicxml,.alphatex,.atex,.tex"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void open(file)
          }}
        />
        <select aria-label="Track" value={track} onChange={(event) => setTrack(Number(event.target.value))}>
          {loaded.score.tracks.map((each, i) => (
            <option key={i} value={i}>
              {each.name || `Track ${i + 1}`}
            </option>
          ))}
        </select>
        <button
          type="button"
          data-part="review-button"
          onClick={() => (stopRef.current ? void stopRef.current() : record(TAKE_BARS))}
        >
          {click !== null ? "Stop recording" : `Record bars ${TAKE_BARS.first + 1}–${TAKE_BARS.last + 1}`}
        </button>
        <button type="button" onClick={save}>
          Save {loaded.format === "gp7" ? ".gp" : ".alphatex"}
        </button>
      </header>
      {click === null ? null : <p role="status">{`Recording, click ${click}`}</p>}
      {problem === null ? null : <p role="alert">{problem}</p>}
      <NotationEditor
        score={loaded.score}
        track={track}
        takes={{ storeKey: `playground:${loaded.name}`, recorded, onRecordAgain: record }}
        onEdit={({ placement }) => setEdits((count) => ({ ...count, [placement]: count[placement] + 1 }))}
      />
      <footer data-testid="edits">{`Edits: ${edits.note} by the note, ${edits.dock} docked`}</footer>
    </main>
  )
}

createRoot(document.getElementById("root")!).render(<Page />)
