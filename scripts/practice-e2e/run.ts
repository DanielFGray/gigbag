/**
 * Plays a synthetic take over a score into `ScorePractice` through Chromium's
 * fake microphone, and checks what the player sees: the live trace, the result,
 * its views, the marks on the drawn score and the "Work on" chip. The unit
 * tests cannot reach this path: the mic and worklet, the pitch worker, and
 * alphaTab redrawing the marked score in its render worker.
 *
 * The fake microphone plays a WAV file: clicks at 120 BPM, as speakers would
 * put them into the mic, and from the 4th to the 8th second a plucked A2 on
 * each click. The run's four bars last 8 seconds and start after the count-in,
 * so the plucks stop before its last bar, which is missed whole. The session
 * measures the phase of the file's clicks as the latency. Run with `bun run e2e:practice`; it needs /usr/bin/chromium, or
 * CHROMIUM=<path>. SHOTS=<folder> saves screenshots at two widths.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { chromium } from "playwright-core"
import type { Envelope } from "../../src/click/envelope.ts"
import type { ScoreTakeReport } from "../../src/charts/score-report.ts"
import { MARK_COLOURS, MISSED_TEXT } from "../../src/charts/take-marks.ts"
import { mix, mixClick, noise, pluck, SAMPLE_RATE } from "../../src/click/synth.ts"
import { alphaTabAssets } from "../../src/vite.ts"
import { toWav } from "../click-e2e/wav.ts"

const BEAT_SECONDS = 0.5
const SECONDS = 40
const FIRST_NOTE_SECONDS = 4
const LAST_NOTE_SECONDS = 8
/** Count-in, four bars, and pitch transcription on a slow machine. */
const TAKE_TIMEOUT_MS = 90_000

type Middleware = (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void

const root = join(import.meta.dir, "../..")
const dist = join(root, "node_modules/@coderline/alphatab/dist")
const failures: Array<string> = []
const check = (ok: boolean, failure: string) => void (ok || failures.push(failure))

const built = await Bun.build({ entrypoints: [join(import.meta.dir, "page.tsx")], target: "browser" })
if (!built.success) throw new AggregateError(built.logs, "the test page did not build")
const script = await built.outputs[0]!.text()

// The kit's Vite plugin serves the worklet, the pitch worker and alphaTab's files as it would in an app.
let middleware: Middleware | undefined
const plugin = alphaTabAssets()
;(plugin.configResolved as (config: object) => void)({ root, command: "serve", base: "/" })
await (plugin.configureServer as (server: object) => unknown)({
  middlewares: { use: (fn: Middleware) => (middleware = fn) },
})
const server = createServer((request, response) =>
  middleware!(request, response, () => {
    const pathname = new URL(request.url ?? "/", "http://localhost").pathname
    const send = (type: string, body: string | Uint8Array) => {
      response.setHeader("content-type", type)
      response.end(body)
    }
    // The ESM build starts its worker and worklet from next to the page's script.
    if (/^\/alphaTab\.[a-z.]+\.mjs$/.test(pathname))
      return void Bun.file(join(dist, pathname.slice(1)))
        .bytes()
        .then((bytes) => send("text/javascript", bytes))
    if (pathname === "/page.js") return send("text/javascript", script)
    send("text/html", `<!doctype html><div id="root"></div><script type="module" src="/page.js"></script>`)
  }),
)
await new Promise<void>((resolve) => server.listen(0, "localhost", resolve))
const origin = `http://localhost:${(server.address() as AddressInfo).port}`

const dir = mkdtempSync(join(tmpdir(), "gigbag-practice-"))
try {
  const wav = join(dir, "take.wav")
  writeFileSync(wav, toWav(syntheticTake(), SAMPLE_RATE))
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-audio-capture=${wav}`,
      "--autoplay-policy=no-user-gesture-required",
    ],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.on("pageerror", (error) => failures.push(`page error: ${error.message}`))
    await page.goto(origin)
    const listen = page.locator("[data-part=listen]:not([disabled])")
    await listen.click()
    await page.locator("[data-part=point]").first().waitFor({ state: "attached", timeout: TAKE_TIMEOUT_MS })
    await page.locator("[data-part=summary]").waitFor({ timeout: TAKE_TIMEOUT_MS })
    const report = await page.evaluate(
      () =>
        (window as unknown as { practice: { reports: Array<ScoreTakeReport<Envelope>> } }).practice.reports[0] ?? null,
    )
    const summary = (await page.textContent("[data-part=summary]")) ?? ""
    console.log(`summary: ${summary}`)
    if (report === null) throw new Error("the app was not handed the report")
    console.log(`bars: ${report.bars.map((bar) => `${bar.count} played ${bar.missed} missed`).join("; ")}`)
    check(report.bars[3]?.missed === 4, "bar 4, after the plucks stop, is not all missed")
    check(report.whole.count >= 6, `only ${report.whole.count} notes were matched`)
    check(report.whole.bands.ok >= 0.8, `plucks on the click grade ${report.whole.bands.ok} ok`)
    check(report.pitch !== "timing only", "the take has no pitch results")
    check((await page.locator("[data-part=notice]").count()) === 0, "a notice shows after a good take")
    check((await page.locator("svg[data-part=lane]").count()) === 4, "there is not one onset lane per bar")

    // The score: missed notes carry their ✕ and colour, after alphaTab drew it again.
    const score = page.locator("[data-test=score]")
    const marked = async () => {
      const svg = (await score.innerHTML()).toLowerCase()
      return { cross: svg.includes(MISSED_TEXT), colour: svg.includes(MARK_COLOURS.missed) }
    }
    await score.getByText(MISSED_TEXT).first().waitFor({ timeout: 15_000 })
    check((await marked()).colour, "no note on the score has the missed colour")

    if (process.env.SHOTS !== undefined) {
      await page.screenshot({ path: join(process.env.SHOTS, "lanes-1440.png"), fullPage: true })
      await page.setViewportSize({ width: 390, height: 844 })
      await page.screenshot({ path: join(process.env.SHOTS, "lanes-390.png"), fullPage: true })
    }
    await page.getByRole("button", { name: "Ideal against actual" }).click()
    check((await page.locator("svg[data-part=envelope]").count()) === 4, "there is not one envelope pair per bar")
    if (process.env.SHOTS !== undefined)
      await page.screenshot({ path: join(process.env.SHOTS, "envelopes-390.png"), fullPage: true })
    await page.getByRole("button", { name: "Zoomed bar" }).click()
    check((await page.locator("svg[data-part=lane]").count()) === 1, "the zoomed view does not show one bar")
    check((await page.locator("svg[data-part=envelope]").count()) === 1, "the zoomed bar lacks its envelopes")
    if (process.env.SHOTS !== undefined) {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.screenshot({ path: join(process.env.SHOTS, "zoom-1440.png"), fullPage: true })
    }

    // A chip loops its bar in the player.
    await page.locator("button[data-part=chip]", { hasText: "bar 4:" }).click()
    await page
      .waitForFunction(
        () => {
          const { practice } = window as unknown as {
            practice: { playing: boolean; loop: boolean; bars: { first: number; last: number } | null }
          }
          return practice.playing && practice.loop && practice.bars?.first === 3 && practice.bars.last === 3
        },
        null,
        { timeout: 15_000 },
      )
      .catch(() => failures.push("the chip does not loop bar 4"))

    // The next take takes the marks off the score and stops the player; Stop grades nothing.
    await listen.click()
    await score.getByText(MISSED_TEXT).first().waitFor({ state: "detached", timeout: 15_000 })
    check(!(await marked()).cross, "the next take keeps the last one's marks")
    await page.getByRole("button", { name: "Stop" }).click()
    check(((await page.textContent("[data-part=notice]")) ?? "").includes("Nothing was graded"), "Stop says nothing")
  } finally {
    await browser.close()
  }
} finally {
  server.closeAllConnections()
  server.close()
  rmSync(dir, { recursive: true, force: true })
}
for (const failure of failures) console.error(`FAIL ${failure}`)
if (failures.length === 0) console.log("ok")
process.exit(failures.length === 0 ? 0 : 1)

function syntheticTake(): Float32Array {
  const framesPerBeat = BEAT_SECONDS * SAMPLE_RATE
  const signal = noise(SECONDS * SAMPLE_RATE, 0.001, 11)
  for (let beat = 0; beat * framesPerBeat < signal.length; beat++) {
    const at = Math.round(beat * framesPerBeat)
    mixClick(signal, at, 0.5)
    if (at >= FIRST_NOTE_SECONDS * SAMPLE_RATE && at < LAST_NOTE_SECONDS * SAMPLE_RATE)
      mix(signal, pluck(SAMPLE_RATE, 110, beat), at, 0.6)
  }
  return signal
}
