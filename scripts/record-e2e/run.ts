/**
 * Records takes on the recorder page (../record-takes) as a phone would: Chromium at phone width with touch, and a
 * fake microphone playing the click as a speaker would put it into the mic. Checks that tapping two bars selects
 * them, that swiping the score scrolls and keeps the selection, that the latency is measured, and that the audio,
 * sidecar and score reach the computer, or stay downloadable when the upload fails. Run with `bun run e2e:record`;
 * it needs /usr/bin/chromium, or CHROMIUM=<path>. SHOTS=<folder> also saves screenshots.
 */
import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { chromium, type Page, type Route } from "playwright-core"
import { ACCENT_GAIN } from "../../src/click/click.ts"
import { mixClick, noise, SAMPLE_RATE } from "../../src/click/synth.ts"
import { toWav } from "../click-e2e/wav.ts"
import { serveRecorder } from "../record-takes/server.ts"

const PHONE = { width: 390, height: 780 }
/** At 120 BPM a beat is 0.5 s, the longest latency the count-in looks for: whenever the fake mic starts, it is found. */
const BPM = 120
// Sixteen bars, so the score is taller than the screen; each bar's fret number names it.
const TEX = `\\title "Phone Test"
\\tempo ${BPM} . ${Array.from({ length: 16 }, (_, bar) =>
  Array(4)
    .fill(`${bar + 1}.3.4`)
    .join(" "),
).join(" | ")}`

const dir = mkdtempSync(join(tmpdir(), "gigbag-record-e2e-"))
const takesDir = join(dir, "takes")
const failures: Array<string> = []
const expect = (ok: boolean, what: string) => void (ok || failures.push(what))
// A signal ends the run whatever it is waiting for. Playwright's own handlers only ask the browser to close and leave
// the process running; exiting takes the server with it and makes Playwright kill the browser without waiting for it.
for (const [signal, code] of [
  ["SIGINT", 130],
  ["SIGTERM", 143],
] as const)
  process.on(signal, () => {
    rmSync(dir, { recursive: true, force: true })
    process.exit(code)
  })
try {
  const mic = join(dir, "mic.wav")
  writeFileSync(mic, toWav(clicks(60), SAMPLE_RATE))
  const score = join(dir, "Phone Test.atex")
  writeFileSync(score, TEX)
  const other = join(dir, "other.atex")
  writeFileSync(other, '\\title "Another Exercise"\n\\tempo 100 . 3.3.1')
  const library = join(dir, "My Scores")
  mkdirSync(join(library, "Album"), { recursive: true })
  writeFileSync(
    join(library, "Album", "Library Exercise.tex"),
    '\\title "Library Exercise"\n\\tempo 120 . 3.3.4 4.3.4 5.3.4 6.3.4 | 1.3.4 2.3.4 3.3.4 4.3.4',
  )
  const server = await serveRecorder({ port: 0, takesDir, scoreDirs: [library, join(library, "Album")] })
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-audio-capture=${mic}`,
    ],
  })
  try {
    const context = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true, acceptDownloads: true })
    const page = await context.newPage()
    page.on("pageerror", (error) => failures.push(`page error: ${error.message}`))
    const base = `http://localhost:${server.port}`
    await page.goto(base)

    // The page lists the kit's exercises and the extra --scores folder. A listed exercise records without the picker.
    const listed = "soundfont/straight-16ths.atex"
    const libraryLabel = "My Scores/Album/Library Exercise.tex"
    const libraryScore = page.getByRole("button", { name: libraryLabel, exact: true })
    await libraryScore.waitFor({ state: "attached" })
    expect((await libraryScore.count()) === 1, "the --scores folder is not listed")
    await libraryScore.scrollIntoViewIfNeeded()
    expect(await libraryScore.isVisible(), "the --scores entry is not shown")
    await libraryScore.tap()
    await shows(page, "passage", "Bars 1–2")
    await drawn(page, "Library Exercise")
    expect((await text(page, "chosen")).includes(libraryLabel), "the chosen score is not named")
    expect((await pressed(page, libraryLabel)) === "true", "the chosen listed score is not marked")
    const listedButton = page.getByRole("button", { name: listed, exact: true })
    await listedButton.scrollIntoViewIfNeeded()
    await listedButton.tap()
    await shows(page, "passage", "Bar 1")
    await drawn(page, "0")
    expect((await text(page, "chosen")).includes(listed), "the chosen listed score is not named")
    expect((await pressed(page, listed)) === "true", "the chosen listed score is not marked")
    expect((await pressed(page, libraryLabel)) === "false", "another listed score stayed marked as chosen")
    const chosenFile = await page.evaluate(
      () => (document.querySelector("input[type=file]") as HTMLInputElement).files?.length ?? 0,
    )
    expect(chosenFile === 0, "a listed score was chosen through the file picker")
    await shot(page, "0-listed")
    await page.tap("button.main")
    await shows(page, "status", "Speaker-to-mic delay")
    await page.tap("button.main")
    await shows(page, "status", "Saved on the computer")

    const listedFiles = readdirSync(takesDir).sort((a, b) => ext(a).localeCompare(ext(b)))
    expect(listedFiles.length === 3, `the listed take's files are ${listedFiles.join(", ")}`)
    const [listedScore, listedJson, listedWav] = listedFiles as Array<string>
    const listedStem = listedJson!.replace(/\.json$/, "")
    expect(
      listedScore === `${listedStem}.atex` && listedWav === `${listedStem}.wav`,
      `the listed take's files are ${listedFiles.join(", ")}`,
    )
    const listedSidecar = JSON.parse(readFileSync(join(takesDir, listedJson!), "utf8"))
    const fixture = readFileSync(join(import.meta.dir, "../../test/fixtures/soundfont/straight-16ths.atex"))
    expect(listedSidecar.score.file === "straight-16ths.atex", `the listed sidecar names ${listedSidecar.score.file}`)
    expect(
      listedSidecar.score.sha256 === createHash("sha256").update(fixture).digest("hex"),
      "the listed sidecar has the wrong score sha256",
    )
    expect(
      readFileSync(join(takesDir, listedScore!)).equals(fixture),
      "the listed take's score differs from the fixture",
    )
    expect(readFileSync(join(takesDir, listedWav!)).length > 44, "the listed take has no audio samples")
    rmSync(takesDir, { recursive: true, force: true })

    const list = (await (await fetch(`${base}/scores`)).json()) as Array<{ id: string; label: string }>
    const idOf = (label: string) => list.find((entry) => entry.label === label)!.id
    // The kit's pitch exercises are listed unasked, and a folder named twice over lists each file once.
    const labels = list.map((entry) => entry.label)
    expect(labels.includes("pitch/guitar.atex"), "the pitch exercises are not listed")
    const copies = labels.filter((label) => label.endsWith("Library Exercise.tex"))
    expect(copies.join() === libraryLabel, `an overlapping root listed ${copies.join(", ")}`)

    // A late listed answer must not replace a newer listed choice.
    await listedButton.scrollIntoViewIfNeeded()
    const slowChoice = await hold(page, `**/scores/${idOf(listed)}`, "the first listed tap", () => listedButton.tap())
    await libraryScore.scrollIntoViewIfNeeded()
    await libraryScore.tap()
    await shows(page, "passage", "Bars 1–2")
    await drawn(page, "Library Exercise")
    const choiceFinished = page.waitForEvent("requestfinished", {
      predicate: (request) => request.url().endsWith(`/scores/${idOf(listed)}`),
    })
    await slowChoice.continue()
    await choiceFinished
    await frames(page)
    expect((await text(page, "chosen")).includes(libraryLabel), "a late listed answer replaced the newer choice")
    expect((await text(page, "passage")).includes("Bars 1–2"), "a late listed answer changed the score")
    await page.unroute(`**/scores/${idOf(listed)}`)

    // A late answer while recording must neither replace the score nor lose the take.
    await listedButton.scrollIntoViewIfNeeded()
    const slowDuringRecording = await hold(page, `**/scores/${idOf(listed)}`, "the listed tap before Record", () =>
      listedButton.tap(),
    )
    await page.tap("button.main")
    await shows(page, "status", "Speaker-to-mic delay")
    await page.waitForFunction(() => (document.querySelector("input[type=file]") as HTMLInputElement).disabled)
    const recordingFinished = page.waitForEvent("requestfinished", {
      predicate: (request) => request.url().endsWith(`/scores/${idOf(listed)}`),
    })
    await slowDuringRecording.continue()
    await recordingFinished
    await frames(page)
    expect(await page.isVisible("button:has-text('Stop and save')"), "a late answer stopped the recording")
    expect((await text(page, "chosen")).includes(libraryLabel), "a late answer replaced the score during recording")
    expect((await text(page, "passage")).includes("Bars 1–2"), "a late answer changed the score during recording")
    await page.tap("button.main")
    await shows(page, "status", "Saved on the computer")
    const recorded = readdirSync(takesDir).filter((name) => name.endsWith(".json"))
    expect(recorded.length === 1, `the recording left ${readdirSync(takesDir).join(", ")}`)
    const recordedSidecar = JSON.parse(readFileSync(join(takesDir, recorded[0]!), "utf8"))
    expect(recordedSidecar.score.file === "Library Exercise.tex", `the recorded score is ${recordedSidecar.score.file}`)
    expect(recordedSidecar.score.title === "Library Exercise", `the recorded title is ${recordedSidecar.score.title}`)
    await page.unroute(`**/scores/${idOf(listed)}`)
    rmSync(takesDir, { recursive: true, force: true })

    // The device picker is cleared after a choice, named by the page, and a listed choice does not name its old file.
    await page.setInputFiles("input[type=file]", score)
    await shows(page, "passage", "Bars 1–16")
    await drawn(page, "Phone Test")
    expect((await text(page, "chosen")).includes("Phone Test.atex"), "the chosen device file is not named")
    await libraryScore.scrollIntoViewIfNeeded()
    await libraryScore.tap()
    await shows(page, "passage", "Bars 1–2")
    await drawn(page, "Library Exercise")
    expect(
      await page.evaluate(() => (document.querySelector("input[type=file]") as HTMLInputElement).value === ""),
      "the file picker kept naming a file after a listed score was chosen",
    )
    await page.setInputFiles("input[type=file]", score)
    await shows(page, "passage", "Bars 1–16")
    await drawn(page, "Phone Test")
    expect((await text(page, "chosen")).includes("Phone Test.atex"), "choosing the same file again did not load it")

    await tapFret(page, 2)
    await shows(page, "passage", "Bar 2 ")
    await tapFret(page, 3)
    await shows(page, "passage", "Bars 2–3")
    expect(await highlighted(page), "the selected bars are not highlighted")
    await shot(page, "1-selected")

    // A swipe that starts on the score scrolls the page and leaves the selection.
    const from = await fret(page, 3)
    const before = await page.evaluate(() => scrollY)
    // Raw touch events, which Chromium scrolls by (its scroll gesture does nothing headless).
    const cdp = await context.newCDPSession(page)
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: Array<{ x: number; y: number }>) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints })
    // The scrollIntoView above can deliver its scrollend late, so only one from further down ends the swipe.
    await page.evaluate((start) => {
      addEventListener("scrollend", () => {
        if (scrollY > start) document.body.dataset.swiped = ""
      })
    }, before)
    await touch("touchStart", [from])
    for (let up = 20; up <= 280; up += 20) await touch("touchMove", [{ x: from.x, y: from.y - up }])
    await touch("touchEnd", [])
    // A tap while the page still coasts only stops it.
    await page.waitForSelector("body[data-swiped]").catch((cause) => {
      throw new Error("a swipe did not scroll the page", { cause })
    })
    expect((await text(page, "passage")).startsWith("Bars 2–3"), "a swipe on the score lost the selection")
    expect(await highlighted(page), "a swipe on the score lost the highlight")

    const layout = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      small: [...document.querySelectorAll("button, select, input, textarea, a[download]")]
        .filter((e) => e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().height < 44)
        .map((e) => e.outerHTML.slice(0, 80)),
    }))
    expect(layout.width <= PHONE.width, `the page is ${layout.width} px wide on a ${PHONE.width} px screen`)
    expect(layout.small.length === 0, `controls under 44 px high: ${layout.small.join(", ")}`)

    await page.tap("button.main")
    await shows(page, "status", "Speaker-to-mic delay")
    expect(await page.isDisabled("input[type=file]"), "another score can be chosen during a take")
    await shot(page, "2-recording")
    await page.tap("button.main")
    await shows(page, "status", "Saved on the computer")
    await shot(page, "3-saved")

    const [scoreCopy, json, wav] = readdirSync(takesDir).sort((a, b) => ext(a).localeCompare(ext(b))) as Array<string>
    const stem = json!.replace(/\.json$/, "")
    expect(
      scoreCopy === `${stem}.atex` && wav === `${stem}.wav`,
      `the take's files are ${readdirSync(takesDir).join(", ")}`,
    )
    const sidecar = JSON.parse(readFileSync(join(takesDir, json!), "utf8"))
    console.log(`take: ${stem}; latency ${sidecar.latency.measuredMs} ms; ${sidecar.click.clickFrames.length} clicks`)
    expect(typeof sidecar.latency.measuredMs === "number", "the latency was not measured")
    expect(sidecar.bars.first === 1 && sidecar.bars.last === 2, `recorded bars ${JSON.stringify(sidecar.bars)}`)
    expect(readFileSync(join(takesDir, scoreCopy!), "utf8") === TEX, "the score's copy differs from the score")
    // The count-in alone is 4 s of 16-bit mono.
    expect(readFileSync(join(takesDir, wav!)).length > 3 * 2 * sidecar.audio.sampleRate, "the audio is too short")

    // The upload fails: the take stays on the page, downloadable, and can be sent again.
    await page.route("**/takes", (route) => route.abort())
    await page.tap("button.main")
    await shows(page, "status", "Speaker-to-mic delay")
    await page.tap("button.main")
    await shows(page, "status", "Not saved on the computer. The server could not be reached.")
    await shot(page, "4-not-saved")
    // Choosing another score would drop the take, so it asks first, from the list or the device.
    const askedListed = await dismissed(page, "a listed score over an unsaved take", () =>
      page.getByRole("button", { name: listed, exact: true }).tap(),
    )
    expect(askedListed.includes("not saved"), "a listed score dropped an unsaved take without asking")
    const asked = await dismissed(page, "a device file over an unsaved take", () =>
      page.setInputFiles("input[type=file]", other),
    )
    expect(asked.includes("not saved"), "another score dropped an unsaved take without asking")
    // One file of the two saved: the take is still at risk, so Record asks first.
    await save(page, "Download audio", ".wav")
    let warned = ""
    page.once("dialog", (dialog) => ((warned = dialog.message()), void dialog.dismiss()))
    await page.tap("button.main")
    await page.evaluate(() => 0)
    if (!warned.includes("not saved"))
      throw new Error("Record dropped a take with only its audio saved, without asking")
    await save(page, "Download details", ".json")
    await page.unroute("**/takes")
    await page.tap("button:has-text('Upload again')")
    await shows(page, "status", "Saved on the computer")
    const foreign = await fetch(`http://localhost:${server.port}/takes`, {
      method: "POST",
      headers: { "sec-fetch-site": "cross-site" },
      body: new FormData(),
    })
    expect(foreign.status === 403, `another site's upload got ${foreign.status}`)
    expect(readdirSync(takesDir).length === 6, `two takes left ${readdirSync(takesDir).length} files`)

    // A slow upload that answers after the next take is finished says nothing about that take.
    let slow: Route | undefined
    await page.route("**/takes", (route) => (slow === undefined ? void (slow = route) : void route.abort()))
    await page.tap("button.main")
    await shows(page, "status", "Speaker-to-mic delay")
    await page.tap("button.main")
    await shows(page, "status", "Saving ")
    page.once("dialog", (dialog) => void dialog.accept())
    await page.tap("button.main")
    await shows(page, "status", "Speaker-to-mic delay")
    await page.tap("button.main")
    await shows(page, "status", "Not saved on the computer")
    const answered = page.waitForEvent("requestfinished")
    await slow!.continue()
    await answered
    // Two frames: the page has read the answer and drawn what it made of it.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    const after = await text(page, "status")
    expect(after.startsWith("Not saved"), `an earlier take's answer changed the status to: ${after}`)

    // GET /scores failing must say so, while keeping the file picker.
    const failedList = await context.newPage()
    failedList.on("pageerror", (error) => failures.push(`page error: ${error.message}`))
    await failedList.route("**/scores", (route) => route.abort())
    await failedList.goto(base)
    await shows(failedList, "scores-error", "score list could not be loaded")
    expect(await failedList.isVisible("input[type=file]"), "the file picker vanished with the score list")
    await failedList.close()

    // A listed id names the same file after a restart, even when another file is added before it.
    const stableDir = join(dir, "stable")
    mkdirSync(stableDir)
    const bBytes = "\\tempo 90 . 3.3.4 4.3.4"
    writeFileSync(join(stableDir, "b.atex"), bBytes)
    const first = await serveRecorder({ port: 0, takesDir, scoreDirs: [stableDir] })
    const firstScores = (await (await fetch(`http://localhost:${first.port}/scores`)).json()) as Array<{
      id: string
      label: string
    }>
    const oldB = firstScores.find((entry) => entry.label === "stable/b.atex")!
    await first.stop(true)
    writeFileSync(join(stableDir, "a.atex"), "\\tempo 55 . 3.3.4 4.3.4")
    const second = await serveRecorder({ port: 0, takesDir, scoreDirs: [stableDir] })
    const secondScores = (await (await fetch(`http://localhost:${second.port}/scores`)).json()) as Array<{
      id: string
      label: string
    }>
    expect(
      secondScores.find((entry) => entry.label === "stable/b.atex")?.id === oldB?.id,
      "a listed score's id changed after another file was added",
    )
    const oldAnswer = await fetch(`http://localhost:${second.port}/scores/${oldB.id}`)
    expect(
      oldAnswer.ok && (await oldAnswer.text()) === bBytes,
      "an old listed id did not return its own file after a restart",
    )
    await second.stop(true)
  } finally {
    await browser.close()
    void server.stop(true)
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
for (const failure of failures) console.error(`FAIL ${failure}`)
process.exitCode = failures.length === 0 ? 0 : 1

/** Waits until alphaTab has drawn a text node unique to the new score, so the previous score's drawing cannot match. */
async function drawn(page: Page, marker: string) {
  await page.waitForFunction(
    (marker) => [...document.querySelectorAll("svg text")].some((text) => text.textContent === marker),
    marker,
  )
}

/** Does `act` and keeps the request it makes to `url` unanswered; fails if it makes none. */
async function hold(page: Page, url: string, what: string, act: () => Promise<void>): Promise<Route> {
  const held = Promise.withResolvers<Route>()
  await page.route(url, held.resolve)
  await Promise.all([
    page.waitForRequest(url).catch((cause) => {
      throw new Error(`${what} requested nothing from ${url}`, { cause })
    }),
    act(),
  ])
  return held.promise
}

/** Does `act`, dismisses the question it raises and returns its words; fails if none is raised. */
async function dismissed(page: Page, what: string, act: () => Promise<void>): Promise<string> {
  const [message] = await Promise.all([
    page.waitForEvent("dialog").then(
      async (dialog) => {
        await dialog.dismiss()
        return dialog.message()
      },
      (cause) => {
        throw new Error(`${what} raised no question`, { cause })
      },
    ),
    act(),
  ])
  return message
}

/** The aria-pressed value of a listed score button. */
async function pressed(page: Page, name: string): Promise<string | null> {
  return page.getByRole("button", { name, exact: true }).getAttribute("aria-pressed")
}

/** Waits for two frames, so the page has read an answer it was expecting and drawn what it made of it. */
async function frames(page: Page) {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
}

/** Waits until the element marked `test` shows `words`; a run that never does ends here, with what it showed. */
async function shows(page: Page, test: string, words: string) {
  await page
    .waitForFunction(
      ([test, words]) => document.querySelector(`[data-test=${test}]`)?.textContent?.includes(words!),
      [test, words] as const,
      { timeout: 20_000 },
    )
    .catch(async () => {
      await shot(page, "failed")
      throw new Error(`${test} never showed "${words}": ${await text(page, test)}`)
    })
}

/** Taps a download link and checks the file it saves. */
async function save(page: Page, link: string, suffix: string) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.tap(`text=${link}`)])
  if (!download.suggestedFilename().endsWith(suffix)) throw new Error(`${link} saved ${download.suggestedFilename()}`)
}

/** Whether the score shows a highlighted box. */
function highlighted(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    [...document.querySelectorAll(".at-selection div")].some((box) => {
      const { width, height } = box.getBoundingClientRect()
      return width > 0 && height > 0 && getComputedStyle(box).backgroundColor !== "rgba(0, 0, 0, 0)"
    }),
  )
}

async function text(page: Page, test: string): Promise<string> {
  return (await page.textContent(`[data-test=${test}]`)) ?? ""
}

/** The middle of the first tab number `n` on screen, scrolled to the middle of the view. */
async function fret(page: Page, n: number): Promise<{ x: number; y: number }> {
  const number = page.locator("svg text", { hasText: new RegExp(`^\\s*${n}\\s*$`) }).first()
  await number.evaluate((element) => element.scrollIntoView({ block: "center" }))
  const box = (await number.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function tapFret(page: Page, n: number) {
  const { x, y } = await fret(page, n)
  await page.touchscreen.tap(x, y)
}

async function shot(page: Page, name: string) {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`) })
}

function ext(name: string): string {
  return name.slice(name.lastIndexOf("."))
}

/** The click at BPM, as the mic would hear it, over a quiet room. */
function clicks(seconds: number): Float32Array {
  const signal = noise(seconds * SAMPLE_RATE, 0.001, 11)
  const beat = (60 / BPM) * SAMPLE_RATE
  for (let at = 0; at < signal.length; at += beat) mixClick(signal, Math.round(at), 0.5 * ACCENT_GAIN)
  return signal
}
