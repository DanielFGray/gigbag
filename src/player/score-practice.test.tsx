import { afterEach, expect, spyOn, test } from "bun:test"
import { Deferred, Effect } from "effect"
import { act } from "react"
import { installFakeMic, restoreAudio } from "../../test/fake-mic.ts"
import { render } from "../../test/render.tsx"
import { scoreOf } from "../../test/score.ts"
import { Session } from "../click/session.ts"
import { mixClick, noise, SAMPLE_RATE } from "../click/synth.ts"
import { ScorePractice, type ScorePracticeProps } from "./score-practice.tsx"

// A drum track, so grading needs no pitch worker.
const score = scoreOf("\\tempo 120 . \\articulation K 36 \\instrument percussion :4 K K K K")
const noop = () => {}
const player = {
  state: { track: 0, selection: null, speed: 1, playing: false },
  actions: { pause: noop, play: noop, stop: noop, redraw: noop, clearSelection: noop, selectBars: noop, setLoop: noop },
} as unknown as ScorePracticeProps["player"]

let mounted: ReturnType<typeof render> | undefined
afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  restoreAudio()
})

/** Mounts the part, presses Listen, and waits for the mic to open. */
async function listening(onTake?: ScorePracticeProps["onTake"]) {
  const mic = installFakeMic()
  mounted = render(<ScorePractice score={score} player={player} onTake={onTake} />)
  const { host } = mounted
  const listen = host.querySelector<HTMLButtonElement>("[data-part=listen]")!
  await act(async () => {
    listen.click()
    await Effect.runPromise(Deferred.await(mic.open))
  })
  return { mic, host, listen }
}

/** Resolves once `seen` holds of the part. React renders on its own here, outside `act`, as in a browser. */
async function until(host: HTMLElement, seen: () => boolean) {
  const environment = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
  const before = environment.IS_REACT_ACT_ENVIRONMENT
  environment.IS_REACT_ACT_ENVIRONMENT = false
  await new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => look())
    const look = () => {
      if (!seen()) return
      observer.disconnect()
      resolve()
    }
    observer.observe(host, { subtree: true, childList: true, characterData: true })
    look()
  })
  environment.IS_REACT_ACT_ENVIRONMENT = before
}

test("an app that fails to save a take is told of, and the part listens again", async () => {
  const { mic, host, listen } = await listening(() => {
    throw new Error("the disk is full")
  })
  // Clicks every beat from the first frame: whenever the count-in starts, its clicks are heard within a beat. 9 s
  // outlasts the count-in of eight beats, the bar and the tail.
  const signal = noise(9 * SAMPLE_RATE, 0.001, 11)
  for (let at = 0; at < signal.length; at += SAMPLE_RATE / 2) mixClick(signal, at, 0.5)
  for (let start = 0; start < signal.length; start += 1024) mic.play(start, signal.subarray(start, start + 1024))

  await until(host, () => listen.textContent === "Listen")
  expect(listen.disabled).toBe(false)
  expect(host.querySelector("[role=alert]")?.textContent).toContain("the disk is full")
})

test("a take whose analysis faults ends, and says why", async () => {
  const hear = spyOn(Session.prototype, "hear").mockImplementation(() => {
    throw new Error("analysis fault")
  })
  const { mic, host, listen } = await listening()
  mic.play(0, new Float32Array(1024))

  await until(host, () => listen.textContent === "Listen")
  expect(host.querySelector("[role=alert]")?.textContent).toContain("analysis fault")
  hear.mockRestore()
})
