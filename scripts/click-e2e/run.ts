/**
 * Checks the click parts in Chromium, in two parts. The unit tests cannot reach
 * these paths: the worklet loading from its file, the mic opened by its
 * deviceId, and the hook folding the engine's events.
 *
 * Chromium's fake microphones, which beep, prove the way in: the page opens the
 * one chosen, and its sound reaches the meter. Then a synthetic take replaces
 * the device (synthetic-mic.ts), and the offsets the chart reports are checked
 * against the ones played: clicks at 100 BPM, as speakers would put them into
 * the mic, from the 8th second drum hits at known offsets from the clicks, and
 * later a clean A2 tone, held until the page closes, for the tuner and pitch
 * trace. The page's own clicks do not reach the take, so the take's clicks
 * stand in for them; the session measures their phase as the latency. Run with
 * `bun run e2e`; it needs /usr/bin/chromium, or CHROMIUM=<path>. SHOTS=<folder>
 * also saves a screenshot of the tuner and trace.
 */
import { join } from "node:path"
import { chromium, errors, type Page } from "playwright-core"
import { CAPTURE_WORKLET_PATH, captureWorkletSource } from "../../src/click/capture-worklet.ts"
import { ACCENT_GAIN, BEAT_GAIN } from "../../src/click/click.ts"
import { ENVELOPE_FLOOR_DB, type Envelope, envelopeDb } from "../../src/click/envelope.ts"
import { drum, mix, mixClick, noise, SAMPLE_RATE } from "../../src/click/synth.ts"
import { exitOnSignal } from "../exit-on-signal.ts"
import { FIRST_CLICK_SECONDS, installSyntheticMic } from "./synthetic-mic.ts"

const BPM = 100
const PATTERN_MS = [-20, -10, 0, 10, 20, 5, -5, 0]
const FIRST_HIT_SECONDS = 8
/** The timing check waits for this many notes: the pattern once through, and half again. */
const NOTES = 12
/** From the take's start to its tone, and room for a slow machine. */
const TAKE_TIMEOUT_MS = 40_000
/** Room for a slow machine: the fake mic beeps more than once a second. */
const MIC_TIMEOUT_MS = 10_000
/** After the drum take, a sustained A2 tone for the tuner and pitch trace. */
const TONE_SECONDS = 22
/**
 * The end of the take, which the mic repeats: one bar of clicks over the tone. It holds whole beats and whole cycles of
 * 110 Hz, so the repeat has no seam.
 */
const HELD_SECONDS = 4 * (60 / BPM)
/** The tone has faded in well before the part that repeats. */
const SECONDS = TONE_SECONDS + 1 + HELD_SECONDS
/** Pocket's bar: the worst note may be this far from what was played. */
const TOLERANCE_MS = 1.5

const failures: Array<string> = []
const built = await Bun.build({ entrypoints: [join(import.meta.dir, "page.tsx")], target: "browser" })
if (!built.success) throw new AggregateError(built.logs, "the test page did not build")
const script = await built.outputs[0]!.text()
const server = Bun.serve({
  port: 0,
  fetch: (request) => {
    const { pathname } = new URL(request.url)
    // The worklet is a file the Vite plugin serves in an app; the test serves the same text.
    if (pathname === CAPTURE_WORKLET_PATH)
      return new Response(captureWorkletSource(), { headers: { "content-type": "text/javascript" } })
    return pathname === "/page.js"
      ? new Response(script, { headers: { "content-type": "text/javascript" } })
      : new Response(`<!doctype html><div id="root"></div><script type="module" src="/page.js"></script>`, {
          headers: { "content-type": "text/html" },
        })
  },
})
exitOnSignal()
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ],
})
try {
  const openPage = async () => {
    const page = await browser.newPage()
    page.on("pageerror", (error) => failures.push(`page error: ${error.message}`))
    return page
  }
  const origin = `http://localhost:${server.port}`

  const micPage = await openPage()
  // A saved mic that is gone: the take fails with words the player can act on.
  await micPage.goto(`${origin}/?mic=unplugged`)
  await micPage.click("[data-test=listen]")
  await micPage
    .waitForFunction(() => document.querySelector("[data-test=status]")?.textContent?.includes("not connected"), null, {
      timeout: 5000,
    })
    .catch(() => failures.push("a gone mic does not say it is not connected"))
  console.log(`a gone mic shows: ${await text(micPage, "status")}`)
  await micPage.click("[data-test=listen]")

  // Choose a fake input that is not the default, by its id, then listen.
  await micPage.goto(origin)
  await micPage.click("[data-test=listen]")
  await micPage.waitForFunction(() => document.querySelector("[data-test=device]")?.textContent !== "")
  await micPage.click("[data-test=listen]")
  const mics = await micPage.$$eval("[data-test=mic] option", (options) =>
    options.map((o) => ({ id: (o as HTMLOptionElement).value, label: o.textContent ?? "" })),
  )
  console.log(`mics: ${mics.map((m) => m.label).join(", ")}`)
  const chosen = mics.find((m) => m.id !== "" && m.id !== "default")
  if (chosen === undefined) failures.push("no fake input besides the default to choose")
  else await micPage.selectOption("[data-test=mic]", chosen.id)
  await micPage.click("[data-test=listen]")
  // Nothing but the stream feeds the meter, so a fill means the fake mic's beep came through it.
  await micPage
    .waitForFunction(() => Number(document.querySelector("[role=meter]")?.getAttribute("aria-valuenow")) > 0, null, {
      timeout: MIC_TIMEOUT_MS,
    })
    .catch(() => failures.push("no sound from the chosen mic reached the meter"))
  const device = await text(micPage, "device")
  console.log(`listening on: ${device}; status: ${await text(micPage, "status")}`)
  if (chosen !== undefined && device !== chosen.label) failures.push(`listened on ${device}, not ${chosen.label}`)
  await micPage.close()

  const page = await openPage()
  await installSyntheticMic(page, syntheticTake(), HELD_SECONDS)
  await page.goto(origin)
  await page.click("[data-test=listen]")
  await page
    .waitForFunction((notes) => document.querySelectorAll("circle[data-offset-ms]").length >= notes, NOTES, {
      timeout: TAKE_TIMEOUT_MS,
    })
    .catch(() => failures.push(`did not hear ${NOTES} notes`))
  console.log(`take: ${await text(page, "status")}`)

  const envelope = JSON.parse(await text(page, "envelope")) as Envelope
  const envelopeLevels = envelopeDb(envelope)
  const loudest = Math.max(...envelopeLevels)
  console.log(`envelope: ${envelope.levels.length} levels at ${envelope.rateHz}/s, loudest ${loudest.toFixed(1)} dBFS`)
  if (envelope.rateHz !== 100) failures.push(`envelope runs at ${envelope.rateHz} values/s, not 100`)
  if (envelope.levels.length < 800) failures.push(`envelope has only ${envelope.levels.length} levels`)
  if (loudest < -20) failures.push(`envelope never heard the take (loudest ${loudest.toFixed(1)} dBFS)`)
  if (!envelopeLevels.some((value) => value === ENVELOPE_FLOOR_DB)) failures.push("envelope never reached silence")

  const offsets = await page.$$eval("circle[data-offset-ms]", (marks) =>
    marks.map((mark) => Number((mark as SVGElement).dataset.offsetMs)),
  )
  console.log(`heard: ${offsets.join(" ")}`)
  const worst = Math.min(
    ...PATTERN_MS.map((_, shift) =>
      Math.max(...offsets.map((ms, i) => Math.abs(ms - PATTERN_MS[(i + shift) % PATTERN_MS.length]!))),
    ),
  )
  console.log(`worst error against the played pattern: ${worst.toFixed(2)} ms over ${offsets.length} notes`)
  if (!(worst <= TOLERANCE_MS)) failures.push(`worst note ${worst.toFixed(2)} ms off, over ${TOLERANCE_MS} ms`)

  // Later in the same take a clean A2 plays: the tuner names it, and the trace draws half a second of it unbroken.
  await page
    .waitForFunction(
      () => {
        const shown = (test: string) => document.querySelector(`[data-test=${test}]`)?.textContent
        const trace = document.querySelector("[data-test=pitch-trace]")
        const stroke = [...(trace?.querySelectorAll<SVGElement>("[data-part=trace]") ?? [])].at(-1)
        const newest = trace?.querySelector<SVGElement>("[data-part=point]")
        return (
          shown("tuner-note") === "A2" &&
          shown("tuner-status") === "in tune" &&
          Number(stroke?.dataset.points) >= 50 &&
          Math.abs(Number(newest?.dataset.midi) - 45) < 0.05
        )
      },
      null,
      { timeout: TAKE_TIMEOUT_MS },
    )
    .catch(() => failures.push("the tuner and the trace did not both show the A2"))
  console.log(`tuner: ${await text(page, "tuner-note")} (${await text(page, "tuner-status")})`)
  if (process.env.SHOTS !== undefined) await page.screenshot({ path: join(process.env.SHOTS, "pitch.png") })
} catch (error) {
  // A page too busy to answer is a failed run: report it with the checks that failed before it.
  if (!(error instanceof errors.TimeoutError)) throw error
  failures.push(`the page did not answer in time (too busy, or what was asked for is not on it): ${error.message}`)
} finally {
  await browser.close()
  void server.stop(true)
}
for (const failure of failures) console.error(`FAIL ${failure}`)
process.exitCode = failures.length === 0 ? 0 : 1

async function text(page: Page, test: string): Promise<string> {
  return (await page.textContent(`[data-test=${test}]`)) ?? ""
}

/**
 * Clicks at BPM from FIRST_CLICK_SECONDS, drum hits at PATTERN_MS from each click after
 * FIRST_HIT_SECONDS until TONE_SECONDS, then a sustained A2 tone for the tuner, to the take's end.
 */
function syntheticTake(): Float32Array {
  const framesPerBeat = (60 / BPM) * SAMPLE_RATE
  const signal = noise(SECONDS * SAMPLE_RATE, 0.001, 11)
  for (let beat = 0; ; beat++) {
    const at = Math.round(FIRST_CLICK_SECONDS * SAMPLE_RATE + beat * framesPerBeat)
    if (at >= signal.length) break
    mixClick(signal, at, 0.5 * (beat % 4 === 0 ? ACCENT_GAIN : BEAT_GAIN))
    const offsetMs = PATTERN_MS[beat % PATTERN_MS.length]!
    if (at >= FIRST_HIT_SECONDS * SAMPLE_RATE && at < TONE_SECONDS * SAMPLE_RATE)
      mix(signal, drum(SAMPLE_RATE, beat), Math.round(at + (offsetMs / 1000) * SAMPLE_RATE))
  }
  const start = Math.round(TONE_SECONDS * SAMPLE_RATE)
  for (let i = start; i < signal.length; i++) {
    const seconds = (i - start) / SAMPLE_RATE
    const fade = Math.min(1, seconds / 0.02)
    signal[i]! += 0.25 * fade * Math.sin(2 * Math.PI * 110 * seconds)
  }
  return signal
}
