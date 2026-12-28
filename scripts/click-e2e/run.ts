/**
 * Plays a synthetic take into the click parts through Chromium's fake
 * microphone, and checks the offsets the chart reports against the ones
 * played. The unit tests cannot reach this path: the worklet loading from
 * its file, the mic opened by its deviceId, and the hook folding the engine's events.
 *
 * The fake microphone plays a WAV file: clicks at 100 BPM, as speakers would
 * put them into the mic, from the 8th second drum hits at known offsets from
 * the clicks, and later a clean A2 tone for the tuner and pitch trace. The
 * page's own clicks do not reach the fake mic, so the file's clicks stand in
 * for them; the session measures their phase as the latency. Run with
 * `bun run e2e`; it needs /usr/bin/chromium, or CHROMIUM=<path>. SHOTS=<folder>
 * also saves a screenshot of the tuner and trace.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { chromium, type Page } from "playwright-core"
import { CAPTURE_WORKLET_PATH, captureWorkletSource } from "../../src/click/capture-worklet.ts"
import { ACCENT_GAIN, BEAT_GAIN } from "../../src/click/click.ts"
import { ENVELOPE_FLOOR_DB, type Envelope, envelopeDb } from "../../src/click/envelope.ts"
import { drum, mix, mixClick, noise, SAMPLE_RATE } from "../../src/click/synth.ts"

const BPM = 100
const PATTERN_MS = [-20, -10, 0, 10, 20, 5, -5, 0]
const SECONDS = 40
const FIRST_HIT_SECONDS = 8
/** The timing check waits for this many notes: the pattern once through, and half again. */
const NOTES = 12
/** From the file's start to the end of its tone, and room for a slow machine. */
const TAKE_TIMEOUT_MS = 40_000
/** After the drum take, a sustained A2 tone for the tuner and pitch trace. */
const TONE_SECONDS = 22
const TONE_LENGTH_SECONDS = 5
/** Pocket's bar: the worst note may be this far from what was played. */
const TOLERANCE_MS = 1.5

const dir = mkdtempSync(join(tmpdir(), "gigbag-click-e2e-"))
const failures: Array<string> = []
try {
  const wav = join(dir, "take.wav")
  writeFileSync(wav, toWav(syntheticTake(), SAMPLE_RATE))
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
    const page = await browser.newPage()
    page.on("pageerror", (error) => failures.push(`page error: ${error.message}`))
    const origin = `http://localhost:${server.port}`

    // A saved mic that is gone: the take fails with words the player can act on.
    await page.goto(`${origin}/?mic=unplugged`)
    await page.click("[data-test=listen]")
    await page
      .waitForFunction(
        () => document.querySelector("[data-test=status]")?.textContent?.includes("not connected"),
        null,
        { timeout: 5000 },
      )
      .catch(() => failures.push("a gone mic does not say it is not connected"))
    console.log(`a gone mic shows: ${await text(page, "status")}`)
    await page.click("[data-test=listen]")

    // Choose a fake input that is not the default, by its id, then listen.
    await page.goto(origin)
    await page.click("[data-test=listen]")
    await page.waitForFunction(() => document.querySelector("[data-test=device]")?.textContent !== "")
    await page.click("[data-test=listen]")
    const mics = await page.$$eval("[data-test=mic] option", (options) =>
      options.map((o) => ({ id: (o as HTMLOptionElement).value, label: o.textContent ?? "" })),
    )
    console.log(`mics: ${mics.map((m) => m.label).join(", ")}`)
    const chosen = mics.find((m) => m.id !== "" && m.id !== "default")
    if (chosen === undefined) failures.push("no fake input besides the default to choose")
    else await page.selectOption("[data-test=mic]", chosen.id)
    await page.click("[data-test=listen]")
    await page
      .waitForFunction((notes) => document.querySelectorAll("circle[data-offset-ms]").length >= notes, NOTES, {
        timeout: TAKE_TIMEOUT_MS,
      })
      .catch(() => failures.push(`did not hear ${NOTES} notes`))
    const device = await text(page, "device")
    console.log(`listening on: ${device}; status: ${await text(page, "status")}`)
    if (chosen !== undefined && device !== chosen.label) failures.push(`listened on ${device}, not ${chosen.label}`)

    const envelope = JSON.parse(await text(page, "envelope")) as Envelope
    const envelopeLevels = envelopeDb(envelope)
    const loudest = Math.max(...envelopeLevels)
    console.log(
      `envelope: ${envelope.levels.length} levels at ${envelope.rateHz}/s, loudest ${loudest.toFixed(1)} dBFS`,
    )
    if (envelope.rateHz !== 100) failures.push(`envelope runs at ${envelope.rateHz} values/s, not 100`)
    if (envelope.levels.length < 800) failures.push(`envelope has only ${envelope.levels.length} levels`)
    if (loudest < -20) failures.push(`envelope never heard the fake mic (loudest ${loudest.toFixed(1)} dBFS)`)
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
  } finally {
    await browser.close()
    void server.stop(true)
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
for (const failure of failures) console.error(`FAIL ${failure}`)
process.exitCode = failures.length === 0 ? 0 : 1

async function text(page: Page, test: string): Promise<string> {
  return (await page.textContent(`[data-test=${test}]`)) ?? ""
}

/**
 * Clicks at BPM from the start, drum hits at PATTERN_MS from each click after
 * FIRST_HIT_SECONDS until TONE_SECONDS, then a sustained A2 tone for the tuner.
 */
function syntheticTake(): Float32Array {
  const framesPerBeat = (60 / BPM) * SAMPLE_RATE
  const signal = noise(SECONDS * SAMPLE_RATE, 0.001, 11)
  for (let beat = 0; beat * framesPerBeat < signal.length; beat++) {
    const at = Math.round(beat * framesPerBeat)
    mixClick(signal, at, 0.5 * (beat % 4 === 0 ? ACCENT_GAIN : BEAT_GAIN))
    const offsetMs = PATTERN_MS[beat % PATTERN_MS.length]!
    if (at >= FIRST_HIT_SECONDS * SAMPLE_RATE && at < TONE_SECONDS * SAMPLE_RATE)
      mix(signal, drum(SAMPLE_RATE, beat), Math.round(at + (offsetMs / 1000) * SAMPLE_RATE))
  }
  const start = Math.round(TONE_SECONDS * SAMPLE_RATE)
  const end = Math.round((TONE_SECONDS + TONE_LENGTH_SECONDS) * SAMPLE_RATE)
  for (let i = start; i < end; i++) {
    const seconds = (i - start) / SAMPLE_RATE
    const fade = Math.min(1, seconds / 0.02, (end - i) / SAMPLE_RATE / 0.02)
    signal[i]! += 0.25 * fade * Math.sin(2 * Math.PI * 110 * seconds)
  }
  return signal
}

/** 16-bit mono PCM. */
function toWav(samples: Float32Array, sampleRate: number): Buffer {
  const out = Buffer.alloc(44 + samples.length * 2)
  out.write("RIFF", 0)
  out.writeUInt32LE(36 + samples.length * 2, 4)
  out.write("WAVEfmt ", 8)
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(1, 22)
  out.writeUInt32LE(sampleRate, 24)
  out.writeUInt32LE(sampleRate * 2, 28)
  out.writeUInt16LE(2, 32)
  out.writeUInt16LE(16, 34)
  out.write("data", 36)
  out.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((s, i) => out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), 44 + i * 2))
  return out
}
