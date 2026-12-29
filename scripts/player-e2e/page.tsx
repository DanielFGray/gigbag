import { createRoot } from "react-dom/client"
import { SeekBar } from "../../src/player/seek-bar.tsx"
import { useScorePlayer } from "../../src/player/use-score-player.ts"

/** Renders of the hook's host and alphaTab's position events; run.ts reads them from `window.counts`. */
const counts = { hostRenders: 0, positionEvents: 0 }
Object.assign(window, { counts })
const listened = new WeakSet<Element>()

// Sixteen bars at 120 BPM: 32 seconds, longer than the measured span.
const TEX = `\\tempo 120 . ${Array.from({ length: 16 }, () => "0.6.4 2.5.4 2.4.4 1.3.4").join(" | ")}`

function Host() {
  counts.hostRenders++
  const { host, state, position, actions } = useScorePlayer({ source: { tex: TEX } })
  return (
    <div>
      <button data-test="play" onClick={actions.play}>
        play
      </button>
      <span data-test="status">{`${state.status} ${state.playing ? "playing" : "stopped"}`}</span>
      <SeekBar position={position} endMs={state.endMs} onSeek={actions.seek} />
      <div
        data-test="score"
        ref={(element) => {
          // A new ref callback runs on each render: listen once per element.
          if (element && !listened.has(element)) {
            listened.add(element)
            element.addEventListener("alphaTab.playerPositionChanged", () => counts.positionEvents++)
          }
          host.current = element
        }}
      />
    </div>
  )
}

createRoot(document.getElementById("root")!).render(<Host />)
