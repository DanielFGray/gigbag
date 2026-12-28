import { afterEach, expect, test } from "bun:test"
import { act } from "react"
import { render } from "../../test/render.tsx"
import { Tuner } from "./tuner.tsx"

let mounted: ReturnType<typeof render> | undefined
afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

const hzOf = (midi: number): number => 440 * 2 ** ((midi - 69) / 12)

function part(host: HTMLElement, name: string): HTMLElement {
  const el = host.querySelector<HTMLElement>(`[data-part='${name}']`)
  if (!el) throw new Error(`no ${name} rendered`)
  return el
}

test("the tuner prompts for a note before the mic hears pitch", () => {
  mounted = render(<Tuner reading={null} parts={{ root: { className: "tuner" } }} />)
  expect(mounted.host.querySelector(".tuner")).not.toBeNull()
  expect(part(mounted.host, "note").textContent).toBe("—")
  expect(part(mounted.host, "cents").textContent).toBe("—")
  expect(part(mounted.host, "status").textContent).toBe("Play a note")
  expect(part(mounted.host, "meter").getAttribute("aria-valuetext")).toBe("No pitch")
  expect(mounted.host.querySelectorAll("[data-part='string']")).toHaveLength(6)
  expect(mounted.host.querySelector("[data-part='string'][data-active]")).toBeNull()
  expect(mounted.host.querySelector("[data-part='mode']")).toBeNull()
})

test("guitar mode names the nearest string and says how far and which way to tune", () => {
  mounted = render(<Tuner reading={{ hz: hzOf(45 + 0.3) }} mode="guitar" />)
  expect(mounted.host.querySelector("[data-part='root']")?.getAttribute("data-in-tune")).toBe("false")
  expect(part(mounted.host, "target").textContent).toBe("5th string · A2")
  expect(part(mounted.host, "note").textContent).toBe("A2")
  expect(part(mounted.host, "cents").textContent).toBe("+30 cents")
  expect(part(mounted.host, "status").textContent).toBe("tune down")
  const active = mounted.host.querySelector("[data-part='string'][data-active]")
  expect(active?.getAttribute("data-midi")).toBe("45")

  mounted.rerender(<Tuner reading={{ hz: hzOf(45) }} mode="guitar" />)
  expect(mounted.host.querySelector("[data-part='root']")?.getAttribute("data-in-tune")).toBe("true")
  expect(part(mounted.host, "status").textContent).toBe("in tune")
  expect(part(mounted.host, "meter").getAttribute("aria-valuetext")).toBe("±0 cents")
})

test("chromatic mode targets the nearest semitone, with no string list", () => {
  mounted = render(<Tuner reading={{ hz: hzOf(61.12) }} mode="chromatic" />)
  expect(part(mounted.host, "note").textContent).toBe("C#4")
  expect(part(mounted.host, "cents").textContent).toBe("+12 cents")
  expect(part(mounted.host, "status").textContent).toBe("tune down")
  expect(mounted.host.querySelector("[data-part='target']")).toBeNull()
  expect(mounted.host.querySelectorAll("[data-part='string']")).toHaveLength(0)
  const meter = part(mounted.host, "meter")
  expect([meter.getAttribute("aria-valuemin"), meter.getAttribute("aria-valuemax")]).toEqual(["-50", "50"])
  const needle = part(mounted.host, "needle")
  expect(needle.style.left).toBe("62%")
})

test("the mode picker sends the chosen tuning", () => {
  const picked: Array<string> = []
  mounted = render(<Tuner reading={null} mode="guitar" onMode={(mode) => picked.push(mode)} />)
  const select = mounted.host.querySelector<HTMLSelectElement>("[data-part='mode'] select")
  expect([...(select?.options ?? [])].map((option) => option.textContent)).toEqual(["Guitar standard", "Chromatic"])
  const nativeValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")
  act(() => {
    nativeValue?.set?.call(select, "chromatic")
    select?.dispatchEvent(new Event("change", { bubbles: true }))
  })
  expect(picked).toEqual(["chromatic"])
})
