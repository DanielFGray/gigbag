import { expect, test } from "bun:test"
import { Effect } from "effect"
import { steadyClicks } from "./clicks.ts"
import { encodeOpus } from "./opus.ts"
import { TakeRecorder } from "./recording.ts"

// Encoding itself needs a browser: `bun run e2e`. Bun has no WebCodecs, as an older phone browser has none.
const takeOf = (latencyMs: number | null) => {
  const recorder = new TakeRecorder()
  const plan = { sampleRate: 48_000, firstClick: 0, framesPerBeat: 24_000, countInBeats: 4, startFrame: 96_000 }
  recorder.hear({ _tag: "Started", plan })
  if (latencyMs !== null) recorder.hear({ _tag: "MeasuredLatency", latencyMs, clickLeak: 0 })
  recorder.hear({ _tag: "Captured", start: 0, samples: new Float32Array(120_000) })
  return recorder.finish(steadyClicks(120, 4))!
}

const failureOf = (take: ReturnType<typeof takeOf>) => Effect.runPromise(Effect.flip(encodeOpus(take)))

test("a take with no measured latency cannot be lined up, so it has no Opus audio", async () => {
  expect((await failureOf(takeOf(null))).message).toContain("delay was not measured")
})

test("a browser with no Opus encoder fails the take with words the player can read", async () => {
  expect((await failureOf(takeOf(40))).message).toBe("This browser cannot encode Opus audio.")
})
