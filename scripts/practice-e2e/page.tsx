import { createRoot } from "react-dom/client"
import { readPhrase } from "../../src/charts/phrase.ts"
import { type BarSpan, barsOfBeatSpan } from "../../src/charts/score-bars.ts"
import { ScorePractice } from "../../src/player/score-practice.tsx"
import { useScorePlayer } from "../../src/player/use-score-player.ts"

/** The player's state and the reports taken; run.ts reads them from `window.practice`. */
const seen = { playing: false, loop: false, bars: null as BarSpan | null, reports: [] as Array<unknown> }
Object.assign(window, { practice: seen })

// Four bars of open A at 120 BPM: a note on every click.
const read = readPhrase(`\\tempo 120 . ${Array.from({ length: 4 }, () => "0.5.4 0.5.4 0.5.4 0.5.4").join(" | ")}`, null)
if (!("score" in read)) throw new Error("the test score did not parse")
const { score } = read

function Page() {
  const player = useScorePlayer({ source: { score } })
  seen.playing = player.state.playing
  seen.loop = player.state.trainer.loop
  seen.bars = player.state.selection === null ? null : barsOfBeatSpan(player.state.selection)
  return (
    <main style={{ fontFamily: "sans-serif", maxWidth: 900, margin: "0 auto", padding: 8 }}>
      <div ref={player.host} data-test="score" />
      <ScorePractice score={score} player={player} onTake={(report) => seen.reports.push(report)} />
    </main>
  )
}

createRoot(document.getElementById("root")!).render(<Page />)
