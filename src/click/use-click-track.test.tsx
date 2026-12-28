import { afterEach, expect, test } from "bun:test"
import { Deferred, Effect } from "effect"
import { act } from "react"
import { installFakeMic, restoreAudio } from "../../test/fake-mic.ts"
import { render } from "../../test/render.tsx"
import type { LivePitch } from "./live-pitch.ts"
import { PitchTrace } from "./pitch-trace.tsx"
import { Tuner } from "./tuner.tsx"
import { type ClickMode, useClickTrack } from "./use-click-track.ts"

let mounted: ReturnType<typeof render> | undefined
afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  restoreAudio()
})

test("live pitch follows the take: tracked while it runs, silent once it stops, empty when the next starts", async () => {
  const mic = installFakeMic()
  let shown!: LivePitch
  function Practice({ mode }: { mode: ClickMode }) {
    const { take, pitch } = useClickTrack({ mode, bpm: 100, beatsPerBar: 4, subdivision: 1, micId: null })
    shown = pitch
    return (
      <>
        <Tuner pitch={pitch} />
        <PitchTrace expected={[]} pitch={pitch} fromMs={-60_000} toMs={60_000} latencyMs={take.latencyMs} />
      </>
    )
  }
  mounted = render(<Practice mode="listen" />)
  const { host } = mounted
  const note = () => host.querySelector("[data-part='note']")!.textContent
  const strokes = () => host.querySelectorAll("[data-part='trace']").length

  await act(async () => {
    await Effect.runPromise(Deferred.await(mic.open))
    const heard = new Promise<void>((resolve) => shown.subscribe(resolve))
    mic.play(
      0,
      Float32Array.from({ length: 4096 }, (_, i) => 0.2 * Math.sin((2 * Math.PI * 110 * i) / 48000)),
    )
    await heard
  })
  expect([note(), strokes()]).toEqual(["A2", 1])

  mounted.rerender(<Practice mode="off" />)
  expect([note(), strokes()]).toEqual(["—", 1])

  mounted.rerender(<Practice mode="listen" />)
  expect([note(), strokes()]).toEqual(["—", 0])
})
