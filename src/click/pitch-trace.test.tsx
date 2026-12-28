import { afterEach, expect, test } from "bun:test"
import { render } from "../../test/render.tsx"
import { PitchTrace } from "./pitch-trace.tsx"

let mounted: ReturnType<typeof render> | undefined
afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

const expected = [
  { atMs: 0, durationMs: 500, pitches: [40] },
  { atMs: 500, durationMs: 500, pitches: [45, 52] },
]
const readings = [
  { atMs: 10, midi: 40.2 },
  { atMs: 40, midi: 40.1 },
  { atMs: 480, midi: 45 },
]

test("draws written notes hollow at their pitches and the live pitch over them", () => {
  mounted = render(<PitchTrace expected={expected} readings={readings} parts={{ root: { className: "trace" } }} />)
  expect(mounted.host.querySelector(".trace")).not.toBeNull()
  expect(mounted.host.querySelector("svg")?.getAttribute("aria-label")).toBe(
    "3 live pitch readings against 2 expected notes",
  )
  const notes = [...mounted.host.querySelectorAll<SVGRectElement>("[data-part='expected']")]
  expect(notes.map((note) => note.dataset.midi)).toEqual(["40", "45", "52"])
  expect(notes.every((note) => note.getAttribute("fill") === "none")).toBe(true)
  // A chord's pitches share an x; the higher pitch is drawn higher up the page.
  expect(notes[1]!.getAttribute("x")).toBe(notes[2]!.getAttribute("x"))
  expect(Number(notes[1]!.getAttribute("y"))).toBeGreaterThan(Number(notes[2]!.getAttribute("y")))
  // The second onset is to the right of the first.
  expect(Number(notes[1]!.getAttribute("x"))).toBeGreaterThan(Number(notes[0]!.getAttribute("x")))
  const traces = [...mounted.host.querySelectorAll("[data-part='trace']")]
  expect(traces.map((trace) => trace.getAttribute("data-points"))).toEqual(["2", "1"])
  const points = traces[0]!
    .getAttribute("d")!
    .match(/-?\d+\.\d+/g)!
    .map(Number)
  // First two readings: time moves right and the slightly lower pitch moves down.
  expect(points[2]!).toBeGreaterThan(points[0]!)
  expect(points[3]!).toBeGreaterThan(points[1]!)
  const latest = mounted.host.querySelector<SVGCircleElement>("[data-part='point']")
  expect(latest?.dataset.midi).toBe("45.00")
  expect(latest?.dataset.atMs).toBe("480.00")
})

test("shifts readings by the measured speaker-to-mic latency", () => {
  mounted = render(<PitchTrace expected={expected} readings={readings} latencyMs={100} />)
  const latest = mounted.host.querySelector<SVGCircleElement>("[data-part='point']")
  expect(latest?.dataset.atMs).toBe("380.00")
})

test("still shows the expected notes before any live pitch arrives", () => {
  mounted = render(<PitchTrace expected={expected} readings={[]} />)
  expect(mounted.host.querySelectorAll("[data-part='expected']")).toHaveLength(3)
  expect(mounted.host.querySelectorAll("[data-part='trace']")).toHaveLength(0)
  expect(mounted.host.querySelector("[data-part='point']")).toBeNull()
  expect(mounted.host.querySelector("svg")?.getAttribute("aria-label")).toBe(
    "0 live pitch readings against 2 expected notes",
  )
})
