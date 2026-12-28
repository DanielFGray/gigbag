import { afterEach, describe, expect, test } from "bun:test"
import { act } from "react"
import { render } from "../../test/render.tsx"
import { scoreOf } from "../../test/score.ts"
import { gradeTake } from "../charts/score-take.ts"
import { TakeResult } from "./take-result.tsx"

const score = scoreOf("\\tempo 120 . 0.6.4 0.6.4 0.6.4 0.6.4 | 0.6.4 0.6.4 0.6.4 0.6.4")
// Bar 1 played, with its last note 60 ms late; bar 2 not played at all.
const report = gradeTake(
  score,
  { track: 0, speed: 1 },
  { notesMs: [0, 500, 1000, 1560], latencyMs: 0, envelope: { rateHz: 100, levels: "" } },
)

const button = (host: HTMLElement, name: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === name)!
const press = (host: HTMLElement, name: string) => act(() => button(host, name).click())
const count = (host: HTMLElement, selector: string) => host.querySelectorAll(selector).length

afterEach(() => localStorage.clear())

describe("TakeResult", () => {
  test("says how the take went and offers the bars to loop", () => {
    const bars: Array<number> = []
    const view = render(<TakeResult score={score} report={report} onBar={(bar) => bars.push(bar)} />)

    expect(view.host.querySelector("p")?.textContent).toContain("75% tight, 0% close, 25% off · 4 missed · 0 extra")
    const { host } = view
    press(host, "Bar 2: 4 missed")
    press(host, "Bar 1: 1 late")
    expect(bars).toEqual([1, 0])
    view.unmount()
  })

  test("switches between the three views, and shows the last choice again", () => {
    const first = render(<TakeResult score={score} report={report} />)
    expect([count(first.host, "svg[aria-label^=Notes]"), count(first.host, "svg[aria-label^=Loudness]")]).toEqual([
      2, 0,
    ])
    press(first.host, "Ideal against actual")
    expect([count(first.host, "svg[aria-label^=Notes]"), count(first.host, "svg[aria-label^=Loudness]")]).toEqual([
      0, 2,
    ])
    press(first.host, "Zoomed bar")
    first.unmount()

    const second = render(<TakeResult score={score} report={report} />)
    expect([count(second.host, "svg[aria-label^=Notes]"), count(second.host, "svg[aria-label^=Loudness]")]).toEqual([
      1, 1,
    ])
    // The zoom opens on the worst bar; another is a press away.
    expect(second.host.querySelector("svg[aria-label^=Notes]")?.getAttribute("aria-label")).toBe(
      "Notes of bar 2: 4 missed",
    )
    press(second.host, "1 !")
    expect(second.host.querySelector("svg[aria-label^=Notes]")?.getAttribute("aria-label")).toBe(
      "Notes of bar 1: 4 played",
    )
    second.unmount()
  })
})
