/**
 * Edits the playground's sample in Chromium at phone width with real touches: a tap opens the pad under the bar, a
 * fret and a drum piece are written, a note is dragged to another string, the pad is docked, the page still scrolls
 * by a swipe, and the saved file holds the edits. Run with `bun run e2e:playground`; it needs /usr/bin/chromium, or
 * CHROMIUM=<path>. SHOTS=<dir> saves screenshots.
 */
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { chromium, type Locator, type Page } from "playwright-core"
import { openScore, saveScore, type OpenScore } from "../../src/editor/score-io.ts"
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

  // A tap opens the pad again, and its dock button puts it under the score. The cursor moves only once alphaTab has
  // drawn the dragged note, and a tap before that would land on the string the note left.
  await page.waitForFunction(
    (before) => {
      const box = document.querySelector("[data-part=cursor]")?.getBoundingClientRect()
      return box !== undefined && box.y + box.height / 2 < before
    },
    from.y - spacing,
    { timeout: 5000 },
  )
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

  // A hit dragged along its line moves to another beat of the bar, and keeps its piece.
  await press("Undock the pad")
  await press("Close the pad")
  const hit = await centre(page.locator("[data-part=cursor]"))
  // The rests of this bar are about 48px apart, so two on is beat 3.
  await swipe(hit, { x: hit.x + 96, y: hit.y })
  await page.waitForFunction(() => document.querySelector("[data-part=status]")?.textContent?.includes("beat 3 of 4"))
  check("dragged hit", await status(), "Bar 2, beat 3 of 4 · Snare · quarter · hit")

  // A Guitar Pro file, opened through the page: a chord is written, its bar is copied, and it is saved as .gp.
  const source = openScore("chord.alphatex", new TextEncoder().encode('\\track "Bass" \\staff {tabs} 3.3.1 | r.1'))
  const file = saveScore(source.score, "gp7", "chord.gp")
  await page.setInputFiles("input[type=file]", {
    name: file.name,
    mimeType: "application/octet-stream",
    buffer: Buffer.from(file.bytes),
  })
  await page.getByRole("button", { name: "Save .gp" }).waitFor()
  await drawn("3").first().waitFor()
  const bass = await centre(drawn("3").first())
  await page.touchscreen.tap(bass.x, bass.y)
  await press("Higher string")
  await press("Fret 5")
  await press("Close the pad")
  await page.getByRole("button", { name: "Copy the bar" }).tap()
  await page.getByRole("button", { name: "Paste the bar" }).tap()
  await page.getByRole("button", { name: "Add a bar" }).tap()
  const copied = await saved(page)
  check("saved name and format", copied.format, "gp7")
  check(
    "saved bars",
    copied.score.tracks[0]!.staves[0]!.bars.map((bar) =>
      bar.voices[0]!.beats.flatMap((beat) => beat.notes.map((note) => note.fret)).sort(),
    ),
    [[3, 5], [3, 5], [], []],
  )

  // With the pad docked, the cursor walks down the score and the page follows it, so the pad never covers it.
  await page.setInputFiles("input[type=file]", {
    name: "long.alphatex",
    mimeType: "text/plain",
    buffer: Buffer.from(`\\staff {tabs} ${Array(24).fill("3.6.1").join(" | ")}`),
  })
  await page.getByRole("button", { name: "Save .alphatex" }).waitFor()
  await drawn("3").first().waitFor()
  const top = await centre(drawn("3").first())
  await page.touchscreen.tap(top.x, top.y)
  await press("Dock the pad")
  for (let bar = 1; bar < 20; bar++) await press("Next beat")
  await statusIs("Bar 20, beat 1 of 1 · string 6 (E2) · whole · fret 3")
  await page
    .waitForFunction(
      () => {
        const box = (part: string) => document.querySelector(`[data-part=${part}]`)!.getBoundingClientRect()
        return box("cursor").top >= 0 && box("cursor").bottom <= box("pad").top
      },
      null,
      { timeout: 5000 },
    )
    .catch(() => failures.push("the cursor went behind the docked pad"))
  // Back by the note, the pad opens under a bar at the foot of the window, and the page brings it into view.
  await press("Undock the pad")
  await page
    .waitForFunction(
      () => {
        const pad = document.querySelector("[data-part=pad][data-placement=note]")?.getBoundingClientRect()
        return pad !== undefined && pad.top >= 0 && pad.bottom <= window.innerHeight
      },
      null,
      { timeout: 5000 },
    )
    .catch(() => failures.push("the pad by the note is off the screen"))

  // By touch alone, a new bar at the end of the score takes a quarter rest and then a note, or a drum hit.
  await page.setInputFiles("input[type=file]", {
    name: "rests.alphatex",
    mimeType: "text/plain",
    buffer: Buffer.from(
      `\\track "G" \\staff {tabs} 3.6.1 |\n\\track "D" \\instrument percussion \\articulation defaults kickhit.1 |`,
    ),
  })
  await page.getByRole("button", { name: "Save .alphatex" }).waitFor()
  for (const [track, start, write] of [
    [0, "3", "Fret 5"],
    [1, null, "Snare"],
  ] as const) {
    await page.selectOption("select[aria-label=Track]", String(track))
    await page.waitForFunction(
      (drums) => document.querySelector("[data-part=status]")?.textContent?.includes(drums ? "Crash" : "string 1"),
      track === 1,
    )
    await page.locator("[data-part=cursor]").waitFor()
    const note = start === null ? await centre(page.locator("[data-part=cursor]")) : await centre(drawn(start).first())
    await page.touchscreen.tap(note.x, note.y)
    await press("Dock the pad")
    await page.getByRole("button", { name: "Add a bar" }).tap()
    await press("Quarter")
    await press("Rest")
    await press("Insert a beat")
    await press("Next beat")
    await press(write)
    await press("Undock the pad")
    await press("Close the pad")
  }
  const rested = await saved(page)
  // Tracks share bars, so the drums' new bar 2 pushes the guitar's to bar 3.
  check(
    "a rest and then a note in the new bar",
    rested.score.tracks.map((each) =>
      each.staves[0]!.bars[each.index === 0 ? 2 : 1]!.voices[0]!.beats.map((beat) => [
        beat.duration,
        beat.notes.map((note) =>
          note.isStringed ? note.fret : each.percussionArticulations[note.percussionArticulation]!.id,
        ),
      ]),
    ),
    [
      [
        [4, []],
        [4, [5]],
      ],
      [
        [4, []],
        [4, [38]],
      ],
    ],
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
