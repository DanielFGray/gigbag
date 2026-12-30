/**
 * Types a short guitar exercise into the tab editor in Chromium with real key presses, then checks the text it
 * wrote, undo and redo, a click on a string, and how long alphaTab takes to draw again after a key.
 * Run with `bun run e2e:editor`; it needs /usr/bin/chromium, or CHROMIUM=<path>. SHOTS=<dir> saves screenshots.
 */
import { join } from "node:path"
import { chromium, type Page } from "playwright-core"
import { read, tabStaff } from "../../src/editor/entry-session.ts"
import { exitOnSignal } from "../exit-on-signal.ts"

/** A key's new drawing must be done within this, at the median. */
const MAX_MEDIAN_RENDER_MS = 150

const dist = join(import.meta.dir, "../../node_modules/@coderline/alphatab/dist")
const failures: Array<string> = []
const built = await Bun.build({ entrypoints: [join(import.meta.dir, "page.tsx")], target: "browser" })
if (!built.success) throw new AggregateError(built.logs, "the test page did not build")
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
      : new Response(
          `<!doctype html><meta charset="utf-8"><div id="root"></div><script type="module" src="/page.js"></script>`,
          {
            headers: { "content-type": "text/html" },
          },
        )
  },
})
exitOnSignal()
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium" })
const shots = process.env.SHOTS
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 760 }, deviceScaleFactor: 2 })
  page.on("pageerror", (error) => failures.push(`page error: ${error.message}`))
  await page.goto(`http://localhost:${server.port}`)
  await page.waitForFunction(() => document.querySelector("[data-part=cursor]") !== null, null, { timeout: 20_000 })
  await page.focus("[data-part=frame]")

  const timings: Array<number> = []
  /** Presses each key, waiting after each for alphaTab to finish drawing when the key changed the text. */
  const keys = async (...pressed: Array<string>) => {
    for (const key of pressed) {
      const before = await probe(page)
      const started = performance.now()
      await page.keyboard.press(key)
      // The editor sends the text while it handles the key, so a change shows as soon as the press is done.
      if ((await probe(page)).changes === before.changes) continue
      await page.waitForFunction((renders) => window.probe.renders > renders, before.renders, { timeout: 5000 })
      timings.push(performance.now() - started)
    }
  }
  /** Two digits pressed together, as one fret: two changes, and a drawing for each. */
  const twoDigits = async (fret: string) => {
    const before = await probe(page)
    await page.keyboard.press(fret[0]!)
    await page.keyboard.press(fret[1]!)
    await page.waitForFunction((renders) => window.probe.renders >= renders + 2, before.renders, { timeout: 5000 })
  }
  const down = (times: number) => Array<string>(times).fill("ArrowDown")
  const up = (times: number) => Array<string>(times).fill("ArrowUp")

  // Bar 1, eighth notes on the low strings: palm-muted open E, then a hammer-on from 5 to 7.
  await keys("+", ...down(5), "0", "p", "ArrowRight", "0", "p", "ArrowRight", "3", "ArrowRight", "5")
  await keys("ArrowRight", "7", "ArrowLeft", "h", "ArrowRight", "ArrowRight")
  await keys(...up(1), "5", "ArrowRight", "7", "ArrowRight", ...up(1), "7", "ArrowRight")
  // Bar 2: a quarter-note double stop with a bend and vibrato on top, an eighth-note triplet, a dotted rest.
  await keys("-", ...up(2))
  await twoDigits("10")
  await keys("ArrowUp")
  await twoDigits("12")
  await keys("b", "v", "ArrowRight", "+", "t", ...down(2), "9", "ArrowRight", "7", "ArrowRight", "5", "ArrowRight")
  await keys("t", "-", ".")
  if (shots) await page.screenshot({ path: join(shots, "tab-editor.png"), fullPage: true })

  const expected = ["8:0/6pm 8:0/6pm 8:3/6 8:5/6h 8:7/6 8:5/5 8:7/5 8:7/4", "4:10/2+12/1bv 8t:9/3 8t:7/3 8t:5/3 4.:r"]
  const typed = barsOf((await probe(page)).tex)
  if (JSON.stringify(typed) !== JSON.stringify(expected))
    failures.push(`typed bars:\n  ${typed.join("\n  ")}\nexpected:\n  ${expected.join("\n  ")}`)
  // What alphaTab drew, not only the text: the two-digit frets are on the tab.
  const drawn = await page.locator("[data-part=score] svg text").allTextContents()
  for (const fret of ["10", "12"]) {
    if (!drawn.some((text) => text.trim() === fret)) failures.push(`the drawn score has no fret ${fret}`)
  }
  const status = await page.textContent("[data-part=status]")
  if (status !== "Bar 2, beat 5 of 5 · string 3 (G3) · quarter, dotted · rest") failures.push(`status: ${status}`)

  // Undo takes the dot away, redo puts it back.
  await keys("Control+z")
  if (!barsOf((await probe(page)).tex)[1]!.endsWith(" 4:r")) failures.push("undo did not take the dot away")
  await keys("Control+Shift+z")
  if (JSON.stringify(barsOf((await probe(page)).tex)) !== JSON.stringify(expected))
    failures.push("redo did not restore")

  // A technique that cannot hold says why.
  await keys("ArrowLeft", "s")
  const hint = await page.textContent("[data-part=hint]")
  if (hint !== "A slide needs a next note on the same string.") failures.push(`hint: ${hint}`)

  // A click three strings below the cursor puts the cursor there, and takes the focus from wherever it was.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  const cell = (await page.locator("[data-part=cursor]").boundingBox())!
  const spacing = cell.height / 1.2
  await page.mouse.click(cell.x + cell.width / 2, cell.y + cell.height / 2 + spacing * 3)
  await page.waitForFunction(() => document.querySelector("[data-part=status]")?.textContent?.includes("string 6"))
  if (shots)
    await page.screenshot({ path: join(shots, "tab-editor-click.png"), clip: { x: 0, y: 0, width: 1000, height: 420 } })

  const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-part"))
  if (focused !== "frame") failures.push(`after a click the focus is on ${focused}, not the editor`)

  // An overfull bar is marked but kept: four beats back is bar 1's last eighth, and insert adds another.
  await keys("ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowLeft", "i")
  const warning = await page.textContent("[data-part=warnings]")
  if (warning !== "Bar 1 is an eighth note too long.") failures.push(`warning: ${warning}`)

  const sorted = [...timings].sort((a, b) => a - b)
  const median = sorted[sorted.length >> 1]!
  console.log(`${timings.length} drawn keys: median ${median.toFixed(0)} ms, slowest ${sorted.at(-1)!.toFixed(0)} ms`)
  if (median > MAX_MEDIAN_RENDER_MS)
    failures.push(`median redraw ${median.toFixed(0)} ms, over ${MAX_MEDIAN_RENDER_MS} ms`)
} finally {
  await browser.close()
  void server.stop()
}
if (failures.length > 0) {
  for (const failure of failures) console.error(`FAIL ${failure}`)
  process.exit(1)
}
console.log("ok")

declare global {
  interface Window {
    probe: { tex: string; changes: number; renders: number }
  }
}

function probe(page: Page) {
  return page.evaluate(() => ({ ...window.probe }))
}

/** Each bar as "duration:fret/string+…", with h (hammer), b (bend), v (vibrato) and pm (palm mute) after a note. */
function barsOf(tex: string): Array<string> {
  const staff = tabStaff(read(tex), 0)!
  const strings = staff.tuning.length
  return staff.bars.map((bar) =>
    bar.voices[0]!.beats.map((beat) => {
      const length = `${beat.duration}${beat.dots ? "." : ""}${beat.tupletNumerator === 3 ? "t" : ""}`
      const notes = beat.notes.map((note) => {
        const marks = `${note.isHammerPullOrigin ? "h" : ""}${note.bendType ? "b" : ""}${note.vibrato ? "v" : ""}${note.isPalmMute ? "pm" : ""}`
        return `${note.fret}/${strings - note.string + 1}${marks}`
      })
      return `${length}:${notes.sort().join("+") || "r"}`
    }).join(" "),
  )
}
