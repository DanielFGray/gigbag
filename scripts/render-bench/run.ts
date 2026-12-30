/**
 * Measures the re-render cost of one edit in Chromium, full against partial, on long scores, for the
 * table in docs/design/score-editor.md. A measurement, not a check: it fails only when a render does.
 * Run with `bun run bench:render`; it needs /usr/bin/chromium, or CHROMIUM=<path>.
 * CPU_SLOWDOWN=4 slows the page's main thread the way Chromium's own throttling does (not its workers).
 */
import { join } from "node:path"
import { chromium } from "playwright-core"
import { exitOnSignal } from "../exit-on-signal.ts"
import type { BenchResult, BenchRun } from "./page.ts"

const dist = join(import.meta.dir, "../../node_modules/@coderline/alphatab/dist")
const built = await Bun.build({ entrypoints: [join(import.meta.dir, "page.ts")], target: "browser" })
if (!built.success) throw new AggregateError(built.logs, "the bench page did not build")
const script = await built.outputs[0]!.text()
const server = Bun.serve({
  port: 0,
  fetch: (request) => {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith("/alphatab/"))
      return new Response(Bun.file(join(dist, pathname.slice("/alphatab/".length))))
    if (/^\/alphaTab\.[a-z.]+\.mjs$/.test(pathname))
      return new Response(Bun.file(join(dist, pathname.slice(1))), { headers: { "content-type": "text/javascript" } })
    return pathname === "/page.js"
      ? new Response(script, { headers: { "content-type": "text/javascript" } })
      : new Response(`<!doctype html><body><script type="module" src="/page.js"></script>`, {
          headers: { "content-type": "text/html" },
        })
  },
})
const slowdown = Number(process.env.CPU_SLOWDOWN ?? 1)
exitOnSignal()
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium" })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await page.goto(`http://localhost:${server.port}`)
  await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: slowdown })
  console.log(`CPU slowdown ${slowdown}x; median ms from the call to postRenderFinished`)
  console.log("bars tracks workers  edited-bar  full  partial")
  for (const [bars, tracks] of [
    [32, 1],
    [200, 1],
    [200, 4],
  ] as const) {
    for (const workers of [false, true]) {
      const run: BenchRun = { bars, tracks, workers, edits: [0, bars / 2, bars - 1], repeats: 9 }
      const results = await page.evaluate(
        (run) => (window as unknown as { bench: (run: BenchRun) => Promise<BenchResult[]> }).bench(run),
        run,
      )
      for (const { edit, fullMs, partialMs } of results)
        console.log(
          [bars, tracks, workers, edit + 1, fullMs.toFixed(0), partialMs.toFixed(0)]
            .map((cell) => String(cell).padStart(6))
            .join(" "),
        )
    }
  }
} finally {
  await browser.close()
  void server.stop()
}
