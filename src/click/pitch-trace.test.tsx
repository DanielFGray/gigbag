import { afterEach, expect, test } from "bun:test"
import { fixedPitch } from "../../test/fixed-pitch.ts"
import { render } from "../../test/render.tsx"
import { KEPT_READINGS } from "./live-pitch.ts"
import { PitchTrace } from "./pitch-trace.tsx"

let mounted: ReturnType<typeof render> | undefined
afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

const parts = (name: string) => [...mounted!.host.querySelectorAll<SVGElement>(`[data-part='${name}']`)]
const num = (el: Element, attribute: string) => Number.parseFloat(el.getAttribute(attribute)!)
const feed = (...readings: ReadonlyArray<readonly [atMs: number, midi: number]>) =>
  fixedPitch(...readings.map(([atMs, midi]) => ({ atMs, midi })))

const written = [
  { atMs: 0, durationMs: 500, pitches: [40] },
  { atMs: 500, durationMs: 500, pitches: [45, 52] },
]

test("a pitch played as written runs along its note's bar, once the latency is taken off", () => {
  const heard = [
    [100, 40],
    [140, 40],
  ] as const
  mounted = render(<PitchTrace expected={written} pitch={feed(...heard)} fromMs={0} toMs={1000} latencyMs={100} />)
  const [low, , high] = parts("expected")
  expect([num(low!, "x"), num(low!, "width")]).toEqual([0, 50])
  expect(num(high!, "x")).toBe(50)
  expect(num(high!, "y")).toBeLessThan(num(low!, "y"))
  const middle = (bar: SVGElement) => num(bar, "y") + num(bar, "height") / 2
  // Heard at 140 ms, played at 40 ms: 4% of the way along.
  expect(num(parts("point")[0]!, "cx")).toBe(4)
  expect(num(parts("point")[0]!, "cy")).toBeCloseTo(middle(low!), 5)

  mounted.rerender(
    <PitchTrace expected={written} pitch={feed(...heard, [700, 52])} fromMs={0} toMs={1000} latencyMs={100} />,
  )
  expect(num(parts("point")[0]!, "cx")).toBe(60)
  expect(num(parts("point")[0]!, "cy")).toBeCloseTo(middle(high!), 5)
  // The silence between the notes breaks the line.
  expect(parts("trace").map((stroke) => stroke.dataset.points)).toEqual(["2", "1"])
})

test("draws only what lies in the window, however long the piece and the session", () => {
  const piece = Array.from({ length: 2000 }, (_, i) => ({ atMs: i * 500, durationMs: 500, pitches: [40 + (i % 12)] }))
  const session = feed(...Array.from({ length: KEPT_READINGS }, (_, i) => [900_000 + i * 10, 45] as const))
  mounted = render(<PitchTrace expected={piece} pitch={session} fromMs={920_000} toMs={921_000} latencyMs={0} />)
  expect(parts("expected").map((bar) => num(bar, "x"))).toEqual([0, 50])
  // Every 10 ms from 920 to 921 s, both ends included.
  expect(parts("trace").map((stroke) => stroke.dataset.points)).toEqual(["101"])
})

test("shows the notes to come before any pitch is heard", () => {
  mounted = render(<PitchTrace expected={written} pitch={feed()} fromMs={0} toMs={1000} latencyMs={null} />)
  expect(parts("expected")).toHaveLength(3)
  expect([...parts("trace"), ...parts("point")]).toEqual([])
})
