/**
 * Edits the playground's sample in Chromium at phone width with real touches: a tap opens the pad under the bar, a
 * fret and a drum piece are written, a note is dragged to another string, the pad is docked, the page still scrolls
 * by a swipe, and the saved file holds the edits. Run with `bun run e2e:playground`; it needs /usr/bin/chromium, or
 * CHROMIUM=<path>. SHOTS=<dir> saves screenshots.
 */
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { chromium, type Locator, type Page } from "playwright-core"
import { openScore, type OpenScore } from "../../src/editor/score-io.ts"
import { servePlayground } from "../playground/server.ts"

const failures: Array<string> = []
const check = (what: string, got: unknown, expected: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(expected))
    failures.push(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(expected)}`)
}
const server = await servePlayground(0)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium" })
const shots = process.env.SHOTS
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 780 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    acceptDownloads: true,
  })
  const page = await context.newPage()
  page.on("pageerror", (error) => failures.push(`page error: ${error.message}`))
  const cdp = await context.newCDPSession(page)
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number, y?: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y: y! }] })
  const swipe = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
    await touch("touchStart", from.x, from.y)
    for (let step = 1; step <= 8; step++) {
      await touch("touchMove", from.x + ((to.x - from.x) * step) / 8, from.y + ((to.y - from.y) * step) / 8)
    }
    await touch("touchEnd")
  }
  await page.goto(`http://localhost:${server.port}`)
  await page.waitForFunction(() => document.querySelector("[data-part=cursor]") !== null, null, { timeout: 20_000 })

  const status = () => page.textContent("[data-part=status]")
  const statusIs = (text: string) =>
    page.waitForFunction((wanted) => document.querySelector("[data-part=status]")?.textContent === wanted, text, {
      timeout: 5000,
    })
  const key = (name: string) =>
    page.getByRole("toolbar", { name: "Entry pad" }).getByRole("button", { name, exact: true })
  const press = async (name: string) => key(name).tap()
  /** A number drawn on the tab, by its text; the first is the earliest bar's. */
  const drawn = (text: string) =>
    page.locator("[data-part=score] svg text").filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) })
  const centre = async (locator: Locator) => {
    const box = (await locator.boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const pad = page.locator("[data-part=pad]")
  const rect = (locator: Locator) => locator.boundingBox().then((box) => box!)

  // A tap on the first note opens the pad under its bar: a phone has no room beside it.
  // alphaTab's glyphs overlap, so the tap is at the number's place and not on its element.
  const first = await centre(drawn("0").first())
  await page.touchscreen.tap(first.x, first.y)
  await statusIs("Bar 1, beat 1 of 7 · string 6 (E2) · eighth · fret 0")
  await pad.waitFor()
  const cursor = await rect(page.locator("[data-part=cursor]"))
  const floating = await rect(pad)
  if (floating.y < cursor.y + cursor.height) failures.push("the floating pad covers the note it edits")
  if (floating.x < 0 || floating.x + floating.width > 390) failures.push("the floating pad leaves the screen")
  if (shots) await page.screenshot({ path: join(shots, "playground-pad.png") })
  await press("Fret 7")
  await statusIs("Bar 1, beat 1 of 7 · string 6 (E2) · eighth · fret 7")
  check("edits reported", await page.textContent("[data-testid=edits]"), "Edits: 1 by the note, 0 docked")

  // Dragging the note up two strings moves it, and the page stays where it is.
  await press("Close the pad")
  const from = await centre(page.locator("[data-part=cursor]"))
  const spacing = (await rect(page.locator("[data-part=cursor]"))).height / 1.2
  const scrolled = () => page.evaluate(() => window.scrollY)
  await swipe(from, { x: from.x, y: from.y - spacing * 2 })
  await statusIs("Bar 1, beat 1 of 7 · string 4 (D3) · eighth · fret 7")
  check("scroll after a drag", await scrolled(), 0)

  // A tap opens the pad again, and its dock button puts it under the score.
  await page.locator("[data-part=cursor]").waitFor()
  const at = await centre(page.locator("[data-part=cursor]"))
  await page.touchscreen.tap(at.x, at.y)
  await press("Dock the pad")
  await page.waitForFunction(() => document.querySelector("[data-part=pad]")?.getAttribute("data-placement") === "dock")
  const docked = await rect(pad)
  if (Math.abs(docked.y + docked.height - 780) > 2) failures.push(`the docked pad ends at ${docked.y + docked.height}`)
  await press("Accent")
  await statusIs("Bar 1, beat 1 of 7 · string 4 (D3) · eighth · fret 7 · accent")
  check("edits after docking", await page.textContent("[data-testid=edits]"), "Edits: 2 by the note, 1 docked")
  // The moved, accented note is drawn: alphaTab has finished drawing the edit.
  await drawn("7").first().waitFor({ timeout: 5000 })
  if (shots) await page.screenshot({ path: join(shots, "playground-docked.png") })

  // A swipe over an empty part of the score still scrolls the page.
  const frame = await rect(page.locator("[data-part=frame]"))
  await swipe({ x: frame.x + 6, y: docked.y - 20 }, { x: frame.x + 6, y: docked.y - 320 })
  await page
    .waitForFunction(() => window.scrollY > 0, null, { timeout: 5000 })
    .catch(() => {
      failures.push("a swipe did not scroll the page")
    })
  await page.evaluate(() => window.scrollTo(0, 0))

  const riff = await saved(page)
  const guitar = riff.score.tracks[0]!.staves[0]!.bars[0]!.voices[0]!.beats[0]!
  // alphaTab counts strings from the lowest: string 4 from the top of six is its 3.
  check(
    "saved note",
    guitar.notes.map((note) => [note.fret, note.string, note.accentuated > 0]),
    [[7, 3, true]],
  )

  // The drum track: a tap on the second bar's first beat, then a piece from the pad.
  await page.selectOption("select[aria-label=Track]", "1")
  await page.waitForFunction(() => document.querySelector("[data-part=status]")?.textContent?.includes("Crash"))
  await page.locator("[data-part=cursor]").waitFor()
  // Seven beats on is the second bar.
  for (let beat = 0; beat < 8; beat++) await press("Next beat")
  check("drum cursor", await status(), "Bar 2, beat 1 of 4 · Crash · quarter · rest")
  await press("Snare")
  await statusIs("Bar 2, beat 1 of 4 · Snare · quarter · hit")
  if (shots) await page.screenshot({ path: join(shots, "playground-drums.png") })
  const groove = await saved(page)
  const drums = groove.score.tracks[1]!
  check(
    "saved hit",
    drums.staves[0]!.bars[1]!.voices[0]!.beats[0]!.notes.map(
      (note) => drums.percussionArticulations[note.percussionArticulation]!.id,
    ),
    [38],
  )
} finally {
  await browser.close()
  void server.stop()
}
if (failures.length > 0) {
  for (const failure of failures) console.error(`FAIL ${failure}`)
  process.exit(1)
}
console.log("ok")

/** The file the Save button downloads, read back. */
async function saved(page: Page): Promise<OpenScore> {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /^Save/ }).tap(),
  ])
  return openScore(download.suggestedFilename(), await readFile(await download.path()))
}
