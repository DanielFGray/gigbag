import { afterEach, expect, test } from "bun:test"
import { act } from "react"
import { fixedPitch } from "../../test/fixed-pitch.ts"
import { render } from "../../test/render.tsx"
import { Tuner } from "./tuner.tsx"

let mounted: ReturnType<typeof render> | undefined
afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

const part = (name: string): HTMLElement | null => mounted!.host.querySelector<HTMLElement>(`[data-part='${name}']`)
const texts = (...names: ReadonlyArray<string>) => names.map((name) => part(name)?.textContent)

const at = (midi: number) => fixedPitch({ atMs: 0, midi })

test("guitar mode follows the pitch sounding: which string, how far off and which way to tune", () => {
  mounted = render(<Tuner pitch={fixedPitch()} />)
  expect(texts("note", "status")).toEqual(["—", "Play a note"])
  expect(mounted.host.querySelectorAll("[data-part='string']")).toHaveLength(6)
  expect(mounted.host.querySelector("[data-part='string'][data-active]")).toBeNull()

  mounted.rerender(<Tuner pitch={at(45.3)} />)
  expect(texts("target", "note", "cents", "status")).toEqual(["5th string", "A2", "+30 cents", "tune down"])
  expect(part("root")!.dataset.inTune).toBe("false")
  expect(mounted.host.querySelector("[data-part='string'][data-active]")?.textContent).toBe("5th string A2")

  mounted.rerender(<Tuner pitch={at(45)} />)
  expect(texts("cents", "status")).toEqual(["±0 cents", "in tune"])
  expect(part("root")!.dataset.inTune).toBe("true")
  expect(part("needle")!.style.left).toBe("50%")

  // E3 is 200 cents over the D string, on a needle that spans 250 either side: halfway to the next string.
  mounted.rerender(<Tuner pitch={at(52)} />)
  expect(texts("note", "cents")).toEqual(["D3", "+200 cents"])
  expect(part("needle")!.style.left).toBe("90%")
})

test("chromatic mode names the nearest semitone and no string", () => {
  mounted = render(<Tuner pitch={at(61.12)} mode="chromatic" />)
  expect(texts("note", "cents", "status")).toEqual(["C#4", "+12 cents", "tune down"])
  expect(part("target")).toBeNull()
  expect(part("strings")).toBeNull()
  // 12 cents sharp on a needle that spans 50 either side.
  expect(part("needle")!.style.left).toBe("62%")
})

test("the mode picker sends the chosen tuning", () => {
  const picked: Array<string> = []
  mounted = render(<Tuner pitch={fixedPitch()} onMode={(mode) => picked.push(mode)} />)
  const select = mounted.host.querySelector<HTMLSelectElement>("[data-part='mode'] select")!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "chromatic")
    select.dispatchEvent(new Event("change", { bubbles: true }))
  })
  expect(picked).toEqual(["chromatic"])
})
