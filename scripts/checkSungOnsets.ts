/**
 * Counts the note starts the click listener misses and the false ones it
 * reports on synthetic sung takes (sungTake.ts), at 48 kHz. A detection
 * matches a note start within WINDOW_SECONDS of it, after the take's median
 * offset is taken out; "spread" is how far matched notes land from that median.
 *
 * Usage: bun scripts/checkSungOnsets.ts
 */
import { LEAD_SECONDS, listen, matchOnsets, median } from "./onsets.ts"
import { SUNG_TAKES } from "./sungTake.ts"

const SAMPLE_RATE = 48000
const WINDOW_SECONDS = 0.1
/** The mic noise under the whole take, lead-in included: a step in it would read as a note. */
const NOISE = 0.001

let notes = 0
let missed = 0
let extra = 0
for (const take of SUNG_TAKES) {
  const onsets = listen(take.render(SAMPLE_RATE), SAMPLE_RATE, NOISE).flatMap(({ frame }) =>
    frame === undefined ? [] : [frame / SAMPLE_RATE - LEAD_SECONDS],
  )
  const score = matchOnsets(take.notes, onsets, WINDOW_SECONDS)
  notes += take.notes.length
  if (score === undefined) {
    missed += take.notes.length
    extra += onsets.length
    console.log(`${take.name.padEnd(20)} unscoreable: ${onsets.length} detections for ${take.notes.length} notes`)
    continue
  }
  missed += score.missed.length
  extra += score.extra.length
  const distances = score.matched
    .flatMap((onset, n) => (onset === undefined ? [] : [Math.abs(onset - take.notes[n]! - score.offset)]))
    .sort((a, b) => a - b)
  console.log(
    `${take.name.padEnd(20)} notes ${take.notes.length} missed ${score.missed.length} extra ${score.extra.length}` +
      `  offset ${ms(score.offset)} spread median ${ms(median(distances))} 90% ${ms(distances[Math.floor(0.9 * (distances.length - 1))]!)} max ${ms(distances.at(-1)!)} ms`,
  )
}
console.log(`total: notes ${notes} missed ${missed} extra ${extra}`)

function ms(seconds: number): string {
  return (seconds * 1000).toFixed(0)
}
