/**
 * Edits the playground's sample in Chromium at phone width with real touches: a tap opens the pad under the bar, a
 * fret and a drum piece are written, a note is dragged to another string, the pad is docked, the page still scrolls
 * by a swipe, and the saved file holds the edits. Then it records a take through Chromium's fake microphone and
 * reviews it: the draft beside the audio, the playing note, each correction, accepting a bar and undoing it, and the
 * take still there after a reload. Run with `bun run e2e:playground`; it needs /usr/bin/chromium, or
 * CHROMIUM=<path>. SHOTS=<dir> saves screenshots.
 */
import { rmSync } from "node:fs"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { chromium, type Locator, type Page } from "playwright-core"
import { mix, mixClick, noise, pluck, SAMPLE_RATE } from "../../src/click/synth.ts"
import { openScore, saveScore, type OpenScore } from "../../src/editor/score-io.ts"
import { toWav } from "../click-e2e/wav.ts"
import { exitOnSignal } from "../exit-on-signal.ts"
import { servePlayground } from "../playground/server.ts"

const failures: Array<string> = []
const check = (what: string, got: unknown, expected: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(expected))
    failures.push(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(expected)}`)
}
const server = await servePlayground(0)
const dir = await mkdtemp(join(tmpdir(), "gigbag-playground-"))
exitOnSignal(() => rmSync(dir, { recursive: true, force: true }))
const microphone = join(dir, "take.wav")
await writeFile(microphone, toWav(syntheticTake(), SAMPLE_RATE))
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-audio-capture=${microphone}`,
    "--autoplay-policy=no-user-gesture-required",
  ],
})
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
  /** A timeout names the status it found, which tells a dropped touch from one that landed elsewhere. */
  const statusIs = async (text: string) => {
    try {
      await page.waitForFunction(
        (wanted) => document.querySelector("[data-part=status]")?.textContent === wanted,
        text,
        { timeout: 5000 },
      )
    } catch (cause) {
      throw new Error(`the status is "${await status()}", expected "${text}"`, { cause })
    }
  }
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
  await reviewTake()
} finally {
  await browser.close()
  server.stop()
  await rm(dir, { recursive: true })
  // Here, so that a step that times out does not hide the checks that failed before it.
  for (const failure of failures) console.error(`FAIL ${failure}`)
}
if (failures.length > 0) process.exit(1)
console.log("ok")

/** The file the Save button downloads, read back. */
async function saved(page: Page): Promise<OpenScore> {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /^Save/ }).tap(),
  ])
  return openScore(download.suggestedFilename(), await readFile(await download.path()))
}

/**
 * A fake microphone: the click at 100 BPM as speakers put it into the mic, and from the end of the count-in a plucked
 * A2 on each click, with a triplet on the second beat and, on the fifth, a second note too far from a 16th and from a
 * triplet to be sure of either.
 */
function syntheticTake(): Float32Array {
  const framesPerBeat = 0.6 * SAMPLE_RATE
  const signal = noise(24 * SAMPLE_RATE, 0.001, 11)
  for (let beat = 0; beat * framesPerBeat < signal.length; beat++) {
    const at = Math.round(beat * framesPerBeat)
    mixClick(signal, at, 0.5)
    if (beat < 8) continue
    for (const into of beat === 9 ? [0, 1 / 3, 2 / 3] : beat === 12 ? [0, 0.355] : [0])
      mix(signal, pluck(SAMPLE_RATE, 110, beat * 3 + into * 3), at + Math.round(into * framesPerBeat), 0.6)
  }
  return signal
}

/** The takes the browser keeps: each one's audio size and how many notes were fixed by hand. */
function storedTakes(page: Page): Promise<Array<{ audio: number; fixes: number }>> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("gigbag")
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const all = open.result.transaction("takes").objectStore("takes").getAll()
          all.onsuccess = () => {
            open.result.close()
            const takes = all.result as Array<{
              recorded: { audio: Blob }
              review?: { adjustments: { fixes: Map<number, unknown> } }
            }>
            resolve(
              takes.map((take) => ({
                audio: take.recorded.audio.size,
                fixes: take.review?.adjustments.fixes.size ?? 0,
              })),
            )
          }
        }
      }),
  )
}

/** Records bars 5–6 and reviews the take, on a phone. */
async function reviewTake() {
  const context = await browser.newContext({
    viewport: { width: 390, height: 780 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    acceptDownloads: true,
  })
  const page = await context.newPage()
  page.on("pageerror", (error) => failures.push(`page error: ${error.message}`))
  /** Requests that could carry the take off this machine. */
  const sent: Array<string> = []
  page.on("request", (request) => {
    const url = new URL(request.url())
    const local = url.protocol === "blob:" || url.protocol === "data:" || url.port === String(server.port)
    if (!local || request.method() !== "GET") sent.push(`${request.method()} ${request.url()}`)
  })
  page.on("dialog", (dialog) => void dialog.accept())
  await page.goto(`http://localhost:${server.port}`)
  await page.locator("[data-part=cursor]").waitFor({ timeout: 20_000 })

  const review = page.getByRole("region", { name: "Take review" })
  const tools = page.getByRole("toolbar", { name: "Score tools" })
  const button = (name: string) => review.getByRole("button", { name, exact: true })
  // Two bars of count-in and the two bars recorded are sixteen clicks.
  const record = async (stopAt: number) => {
    await page
      .getByRole("status")
      .filter({ hasText: new RegExp(`^Recording, click ${stopAt}$`) })
      .waitFor({ timeout: 30_000 })
    await tools.getByRole("button", { name: "Stop recording" }).tap()
  }
  // Select the two empty bars 5–6 inside the editor using the keyboard cursor and toolbar controls.
  await page.locator("[data-part=frame]").focus()
  const moveToBar = async (target: number) => {
    while (!(await page.textContent("[data-part=status]"))?.startsWith(`Bar ${target},`))
      await page.keyboard.press("ArrowRight")
  }
  await moveToBar(5)
  await tools.getByRole("button", { name: "Start bar" }).tap()
  await moveToBar(6)
  await tools.getByRole("button", { name: "End bar" }).tap()
  await page.waitForFunction(() => document.querySelectorAll("[data-part=bar-selection]").length === 2, null, {
    timeout: 5000,
  })
  await tools.getByRole("button", { name: "Record bars 5–6" }).tap()
  await record(16)

  // The draft beside the take's audio.
  await review.locator("[data-part=review-score] svg").first().waitFor({ timeout: 30_000 })
  await review.locator("[data-part=selected]").first().waitFor()
  if (shots) {
    await page.screenshot({ path: join(shots, "review-phone.png"), fullPage: true })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.screenshot({ path: join(shots, "review-wide.png") })
    await page.setViewportSize({ width: 390, height: 780 })
  }
  const which = () => review.locator("[data-part=review-note] span").first().textContent()
  const notes = Number(/of (\d+)/.exec((await which())!)![1])
  check("several notes drafted", notes > 2, true)

  // The unsure beat is listed and marked on the draft, and the list's entry goes to its note.
  const flag = review.getByRole("button", { name: /^Unsure rhythm: bar [56], beat [1-4]$/ })
  await flag.first().tap()
  check("unsure beat marked", (await review.locator("[data-part=unsure]").count()) > 0, true)
  check("the flag goes to its note", (await which())!.startsWith("Note 1 of"), false)
  await button("Previous note").and(page.locator(":not([aria-disabled=true])")).waitFor()
  while (!(await which())!.startsWith("Note 1 of")) await button("Previous note").tap()

  // Playing the audio marks the note it has reached, and the mark moves on.
  await review.locator("audio").evaluate((audio: HTMLAudioElement) => audio.play())
  const mark = review.locator("[data-part=playing]").first()
  await mark.waitFor({ timeout: 20_000 })
  const firstAt = (await mark.boundingBox())!
  await page.waitForFunction(
    ([x, y]) => {
      const box = document.querySelector("[data-part=playing]")?.getBoundingClientRect()
      return box !== undefined && (Math.abs(box.x - x!) > 4 || Math.abs(box.y - y!) > 4)
    },
    [firstAt.x, firstAt.y],
    { timeout: 20_000 },
  )
  await review.locator("audio").evaluate((audio: HTMLAudioElement) => audio.pause())

  // A shape and a chord name, fixed by hand.
  const shape = review.getByRole("form", { name: "Shape" })
  for (const input of await shape.getByRole("spinbutton").all()) await input.fill("")
  await shape.getByRole("spinbutton", { name: "Fret on the E2 string" }).fill("9")
  await button("Set shape").tap()
  await review.getByRole("textbox", { name: "Chord" }).fill("Db13")
  await button("Rename chord").tap()
  await review.getByText(", Db13").waitFor()
  check("fixed shape", await shape.getByRole("spinbutton", { name: "Fret on the E2 string" }).inputValue(), "9")

  // The take moved by a 16th, and back: the fix stays on its note. Then another grid for that note's beat.
  const accept = () => button("Accept bar 5").tap()
  const bar5 = async () => {
    const { score } = await saved(page)
    return score.tracks[0]!.staves[0]!.bars[4]!.voices[0]!.beats.map((beat) => ({
      start: beat.playbackStart,
      tuplet: beat.tupletNumerator,
      chord: beat.chord?.name ?? null,
      frets: beat.notes.map((note) => note.fret),
    }))
  }
  await accept()
  const plain = await bar5()
  const fixed = plain.find((beat) => beat.chord === "Db13")
  check("accepted shape and chord", fixed?.frets, [9])
  // The accepted bar is drawn in the score itself.
  const inScore = page.locator("[data-part=score] svg text").filter({ hasText: "Db13" }).first()
  await page.locator("[data-part=frame]").scrollIntoViewIfNeeded()
  await inScore.waitFor({ timeout: 10_000 }).catch(() => failures.push("the accepted bar is not drawn in the score"))
  if (shots) await page.screenshot({ path: join(shots, "review-accepted.png") })
  await page.getByRole("button", { name: "Undo" }).tap()
  check(
    "bar 5 after undo",
    (await bar5()).map((beat) => beat.frets),
    [[]],
  )

  // The moved notes are read afresh, and this take has a triplet, so by how much is the draft's unit test's business.
  await button("16th later").tap()
  await accept()
  const later = (await bar5()).find((beat) => beat.chord === "Db13")
  check("the fix moves later with its note", [later!.start > fixed!.start, later!.frets], [true, [9]])
  await button("16th earlier").tap()
  await accept()
  check("moved back", await bar5(), plain)

  const triplets = async () => (await bar5()).filter((beat) => beat.tuplet === 3).length
  // The beat the triplet falls on depends on where the fake mic's file had got to, so step to it.
  const grid = review.getByRole("combobox", { name: /^Grid of beat/ })
  for (let note = 0; note < 4 && (await grid.inputValue()) !== "beat-3"; note++) await button("Next note").tap()
  check("the triplet as heard", [await grid.inputValue(), await triplets()], ["beat-3", 3])
  await grid.selectOption({ label: "16ths" })
  await accept()
  check("16ths written", await triplets(), 0)
  await grid.selectOption({ label: "Triplets" })
  await accept()
  check("triplets written again", await triplets(), 3)

  await grid.selectOption({ label: "16ths" })
  await button("16th later").tap()
  await accept()
  const corrected = await bar5()
  await button("Close review").tap()
  await page.getByRole("button", { name: "Review take" }).tap()
  check("reopen has no transcription pending", await review.getByText(/Listening back/).count(), 0)
  await review.locator("[data-part=review-score] svg").first().waitFor({ timeout: 90_000 })
  while (!(await which())!.startsWith("Note 1 of")) await button("Previous note").tap()
  check("chord retained on reopen", (await which())!.includes("Db13"), true)

  await page.getByRole("combobox", { name: "Track" }).selectOption("1")
  await review.waitFor({ state: "detached" })
  await page.getByRole("combobox", { name: "Track" }).selectOption("0")
  await review.locator("[data-part=review-score] svg").first().waitFor({ timeout: 90_000 })
  check("chord retained across tracks", (await which())!.includes("Db13"), true)

  // The take is kept in this browser: a reload brings its review back.
  await page.reload()
  await review.locator("[data-part=review-score] svg").first().waitFor({ timeout: 90_000 })
  check("chord retained on reload", (await which())!.includes("Db13"), true)
  check(
    "shape retained on reload",
    await shape.getByRole("spinbutton", { name: "Fret on the E2 string" }).inputValue(),
    "9",
  )
  await accept()
  check("shift and grid retained on reload", await bar5(), corrected)
  // From the first note to the last and back by keyboard: the buttons keep the focus at both ends.
  for (const [name, end] of [
    ["Next note", notes],
    ["Previous note", 1],
  ] as const) {
    await button(name).focus()
    for (let press = 0; press < notes; press++) await page.keyboard.press("Enter")
    check(`${name} reaches the end`, (await which())!.startsWith(`Note ${end} of`), true)
    check(
      `${name} keeps keyboard focus at the end`,
      await button(name).evaluate((element) => document.activeElement === element),
      true,
    )
  }
  const [kept, ...more] = await storedTakes(page)
  check("takes kept with audio", [kept!.audio > 100_000, kept!.fixes, more.length], [true, 1, 0])

  // The same take open in a second tab, which does not see what the first one does to it.
  const other = await context.newPage()
  other.on("pageerror", (error) => failures.push(`page error in the second tab: ${error.message}`))
  other.on("dialog", (dialog) => void dialog.accept())
  const otherReview = other.getByRole("region", { name: "Take review" })
  const otherButton = (name: string) => otherReview.getByRole("button", { name, exact: true })
  const openOther = async () => {
    await other.goto(`http://localhost:${server.port}`)
    // Its pitches were read in the first tab, so there is nothing long to wait for.
    await otherReview.locator("[data-part=review-score] svg").first().waitFor({ timeout: 15_000 })
  }
  const notKept = other.getByRole("alert").filter({ hasText: "This take is not kept in this browser" })
  await openOther()
  await page.bringToFront()

  // Recording again replaces the take, and deleting it leaves nothing.
  await button("Record again").tap()
  await record(16)
  await review.locator("[data-part=review-score] svg").first().waitFor({ timeout: 90_000 })
  check("still no fix on the new take", await review.getByText(", Db13").count(), 0)
  // The second tab still shows the take that was replaced: nothing done there reaches the new one.
  await other.bringToFront()
  await otherButton("Next note").tap()
  await notKept.waitFor({ timeout: 10_000 }).catch(() => failures.push("no word that the replaced take is not kept"))
  await otherButton("Delete take").tap()
  await otherReview.waitFor({ state: "detached" })
  check(
    "the new take after a stale tab's correction and delete",
    (await storedTakes(other)).map((take) => take.fixes),
    [0],
  )
  await openOther()
  await page.bringToFront()
  await button("Close review").tap()
  await page.getByRole("button", { name: "Review take" }).tap()
  await button("Delete take").tap()
  await review.waitFor({ state: "detached" })
  await other.bringToFront()
  await otherButton("Next note").tap()
  await notKept.waitFor({ timeout: 10_000 }).catch(() => failures.push("no word that the deleted take is not kept"))
  check("takes after a stale tab's correction of a deleted one", await storedTakes(other), [])
  await other.close()
  await page.bringToFront()
  await page.reload()
  await page.locator("[data-part=cursor]").waitFor({ timeout: 20_000 })
  check("review after deleting", await review.count(), 0)
  check("requests off this machine or sending data", sent, [])
  await context.close()
}
