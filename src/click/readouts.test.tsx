import { afterEach, expect, test } from "bun:test"
import { render } from "../../test/render.tsx"
import { MicMeter, OffsetChart, TakeSummary } from "./readouts.tsx"
import type { Band } from "./timing.ts"

let mounted: ReturnType<typeof render> | undefined
afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

const hits = [-12, 0, 25].map((offsetMs, beat) => ({ offsetMs, beat, step: 0, gapMs: 500 }))

test("the chart draws each note in order, late above early, and marks the last", () => {
  mounted = render(<OffsetChart hits={hits} parts={{ mark: { className: "dot" } }} />)
  const marks = [...mounted.host.querySelectorAll("circle")]
  expect(marks.map((m) => m.dataset.offsetMs)).toEqual(["-12.00", "0.00", "25.00"])
  expect(marks.map((m) => m.getAttribute("class"))).toEqual(["dot", "dot", "dot"])
  const [early, onBeat, late] = marks.map((m) => Number(m.getAttribute("cy")))
  expect(late!).toBeLessThan(onBeat!)
  expect(onBeat!).toBeLessThan(early!)
  expect(marks.map((m) => m.hasAttribute("data-last"))).toEqual([false, false, true])
  expect(mounted.host.querySelector("svg")?.getAttribute("aria-label")).toBe(
    "3 notes in order; up is late, down is early",
  )
})

test("the band rect narrows as the notes' gaps grow, and follows the band given", () => {
  const bandHeight = (gapMs: number, band?: Band) => {
    mounted?.unmount()
    mounted = render(
      <OffsetChart
        hits={[-35, 0, 35].map((offsetMs) => ({ offsetMs, gapMs }))}
        height={120}
        {...(band === undefined ? {} : { band })}
      />,
    )
    return Number(mounted.host.querySelector("rect")!.getAttribute("height"))
  }
  // A 75 ms gap grades tightly (±15 ms), a 500 ms one strictly (±8 ms).
  const wide = bandHeight(75)
  expect(bandHeight(500)).toBeLessThan(wide)
  expect(bandHeight(500, () => ({ tightMs: 20, okMs: 50 }))).toBeGreaterThan(wide)
})

test("the chart reaches twice the band it is given when every note is closer", () => {
  mounted = render(<OffsetChart hits={hits} band={() => ({ tightMs: 20, okMs: 50 })} />)
  const edges = [...mounted.host.querySelectorAll("text")].map((label) => label.textContent)
  expect(edges).toEqual(["+40.0 ms late", "−40.0 ms early"])
})

test("the summary names each number", () => {
  mounted = render(<TakeSummary hits={hits} />)
  const labels = [...mounted.host.querySelectorAll("dt")].map((dt) => dt.textContent)
  expect(labels).toEqual(["Notes", "Average", "Spread", "Within ±8 ms"])
  expect(mounted.host.querySelector("dd")?.textContent).toBe("3")
})

test("the summary grades with the band it is given", () => {
  mounted = render(<TakeSummary hits={hits} band={() => ({ tightMs: 30, okMs: 75 })} />)
  const tile = [...mounted.host.querySelectorAll("dl > div")].at(-1)!
  expect([tile.querySelector("dt")?.textContent, tile.querySelector("dd")?.textContent]).toEqual([
    "Within ±30 ms",
    "100%",
  ])
})

test("the mic meter reports its fill as a meter value", () => {
  mounted = render(<MicMeter peak={1} />)
  const meter = mounted.host.querySelector("[role='meter']")
  expect(meter?.getAttribute("aria-valuenow")).toBe("100")
  expect(mounted.host.querySelector<HTMLElement>("[data-part='fill']")?.style.width).toBe("100%")
})
