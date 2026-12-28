import { afterEach, expect, test } from "bun:test"
import { act } from "react"
import { render } from "../../test/render.tsx"
import { PitchFeed } from "./live-pitch.ts"
import { Tuner } from "./tuner.tsx"

let mounted: ReturnType<typeof render> | undefined
afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

const part = (name: string): HTMLElement | null => mounted!.host.querySelector<HTMLElement>(`[data-part='${name}']`)
const texts = (...names: ReadonlyArray<string>) => names.map((name) => part(name)?.textContent)

const hear = (pitch: PitchFeed, midi: number) =>
  act(() => pitch.add({ atMs: 0, hz: 440 * 2 ** ((midi - 69) / 12), midi, clarity: 1 }))

test("guitar mode follows the live pitch: which string, how far off and which way to tune", () => {
  const pitch = new PitchFeed()
  mounted = render(<Tuner pitch={pitch} />)
  expect(texts("note", "status")).toEqual(["—", "Play a note"])
  expect(mounted.host.querySelectorAll("[data-part='string']")).toHaveLength(6)
  expect(mounted.host.querySelector("[data-part='string'][data-active]")).toBeNull()

  hear(pitch, 45.3)
  expect(texts("target", "note", "cents", "status")).toEqual(["5th string", "A2", "+30 cents", "tune down"])
  expect(part("root")!.dataset.inTune).toBe("false")
  expect(mounted.host.querySelector("[data-part='string'][data-active]")?.textContent).toBe("5th string A2")

  hear(pitch, 45)
  expect(texts("cents", "status")).toEqual(["±0 cents", "in tune"])
  expect(part("root")!.dataset.inTune).toBe("true")
  expect(part("needle")!.style.left).toBe("50%")
})

test("chromatic mode names the nearest semitone and no string", () => {
  const pitch = new PitchFeed()
  mounted = render(<Tuner pitch={pitch} mode="chromatic" />)
  hear(pitch, 61.12)
  expect(texts("note", "cents", "status")).toEqual(["C#4", "+12 cents", "tune down"])
  expect(part("target")).toBeNull()
  expect(part("strings")).toBeNull()
  // 12 cents sharp on a needle that spans 50 either side.
  expect(part("needle")!.style.left).toBe("62%")
})

test("the mode picker sends the chosen tuning", () => {
  const picked: Array<string> = []
  mounted = render(<Tuner pitch={new PitchFeed()} onMode={(mode) => picked.push(mode)} />)
  const select = mounted.host.querySelector<HTMLSelectElement>("[data-part='mode'] select")!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "chromatic")
    select.dispatchEvent(new Event("change", { bubbles: true }))
  })
  expect(picked).toEqual(["chromatic"])
})
