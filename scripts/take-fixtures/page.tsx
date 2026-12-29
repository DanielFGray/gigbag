import { createRoot } from "react-dom/client"
import { readPhrase } from "../../src/charts/phrase.ts"
import { ScorePractice } from "../../src/player/score-practice.tsx"
import { useScorePlayer } from "../../src/player/use-score-player.ts"
import { SCORES, type ScoreName } from "./scores.ts"

/**
 * The page the builder grades its takes on (run.ts): one of the fixture
 * scores, by `?score=`, played through `ScorePractice` like the practice e2e.
 * The report lands in `window.practice`; run.ts reads it from there.
 */
const seen = { report: null as unknown, clock: null as unknown, done: false }
Object.assign(window, { practice: seen })

const name = (new URLSearchParams(location.search).get("score") ?? "line") as ScoreName
const tex = SCORES[name]
if (tex === undefined) throw new Error(`no fixture score named ${name}`)
const read = readPhrase(tex, null)
if (!("score" in read))
  throw new Error(`the ${name} score did not parse: ${read.problems.map((p) => p.message).join("; ")}`)
const { score } = read

function Page() {
  const player = useScorePlayer({ source: { score } })
  return (
    <main style={{ fontFamily: "sans-serif", maxWidth: 900, margin: "0 auto", padding: 8 }}>
      <div ref={player.host} data-test="score" />
      <ScorePractice
        score={score}
        player={player}
        onTake={(report, recorded) => {
          seen.report = report
          seen.clock = {
            measuredMs: recorded.latency.measuredMs,
            reportedMs: recorded.latency.reportedMs,
            audioStartFrame: recorded.audioStartFrame,
            firstClickFrame: recorded.click.clickFrames[0],
            startFrame: recorded.click.startFrame,
            sampleRate: recorded.sampleRate,
          }
          seen.done = true
        }}
      />
    </main>
  )
}

createRoot(document.getElementById("root")!).render(<Page />)
