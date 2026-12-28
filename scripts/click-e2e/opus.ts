/**
 * Encodes takes to Opus in Chromium, decodes the files and checks that each click is where the report's clock
 * puts it: a take recorded through the fake microphone, which plays clicks as a speaker would put them into the
 * mic, and a synthetic take at 44.1 kHz, which the encoder has to resample. Part of `bun run e2e`; it needs
 * /usr/bin/chromium, or CHROMIUM=<path>. SHOTS=<folder> also saves the two files.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { chromium } from "playwright-core"
import { CAPTURE_WORKLET_PATH, captureWorkletSource } from "../../src/click/capture-worklet.ts"
import { mixClick, noise, SAMPLE_RATE } from "../../src/click/synth.ts"
import type { Decoded, OpusPage } from "./opus-page.ts"
import { toWav } from "./wav.ts"

/** At 100 BPM a beat is 0.6 s, longer than the longest latency the count-in looks for. */
const BPM = 100
const BEAT_SECONDS = 60 / BPM
/** The count-in is beats 0 to 7; the take stops as beat 16 sounds. */
const LAST_BEAT = 16
/** The run's beats whose clicks are checked, in report time. Beat 0 is half before the audio's start. */
const CHECKED = [1, 4, 7].map((beat) => beat * BEAT_SECONDS)
/**
 * The detector that measures the latency is good to 1.5 ms (`run.ts`), and the onset read here to about 0.6 ms; a
 * browser that resamples for its encoder adds under 1 ms at 44.1 kHz. A decoder that kept the encoder's lead-in
 * would be 6.5 ms out.
 */
const TOLERANCE_MS = 2
const BITS_PER_SECOND = 32_000

const dir = mkdtempSync(join(tmpdir(), "gigbag-opus-e2e-"))
const failures: Array<string> = []
try {
  const mic = join(dir, "mic.wav")
  writeFileSync(mic, toWav(clicks(30), SAMPLE_RATE))
  const built = await Bun.build({ entrypoints: [join(import.meta.dir, "opus-page.ts")], target: "browser" })
  if (!built.success) throw new AggregateError(built.logs, "the test page did not build")
  const script = await built.outputs[0]!.text()
  const server = Bun.serve({
    port: 0,
    fetch: (request) => {
      const { pathname } = new URL(request.url)
      if (pathname === CAPTURE_WORKLET_PATH)
        return new Response(captureWorkletSource(), { headers: { "content-type": "text/javascript" } })
      return pathname === "/page.js"
        ? new Response(script, { headers: { "content-type": "text/javascript" } })
        : new Response(`<!doctype html><script type="module" src="/page.js"></script>`, {
            headers: { "content-type": "text/html" },
          })
    },
  })
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-audio-capture=${mic}`,
      "--autoplay-policy=no-user-gesture-required",
    ],
  })
  try {
    const page = await browser.newPage()
    page.on("pageerror", (error) => failures.push(`page error: ${error.message}`))
    await page.goto(`http://localhost:${server.port}`)
    await page.waitForFunction(() => "recordTake" in window)

    const recorded = await page.evaluate(
      ([bpm, lastBeat, around]) => (window as unknown as OpusPage).recordTake(bpm, lastBeat, around),
      [BPM, LAST_BEAT, CHECKED] as const,
    )
    check("recorded", recorded, CHECKED)

    const times = [0.5, 1.75, 3]
    const synthetic = await page.evaluate(
      ([rate, around]) => (window as unknown as OpusPage).syntheticTake(rate, around),
      [44_100, times] as const,
    )
    check("44.1 kHz", synthetic, times)
  } finally {
    await browser.close()
    void server.stop(true)
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
for (const failure of failures) console.error(`FAIL ${failure}`)
process.exitCode = failures.length === 0 ? 0 : 1

function check(name: string, decoded: Decoded, expected: ReadonlyArray<number>): void {
  const errors = decoded.onsets.map((onset, i) => (onset - expected[i]!) * 1000)
  const kbits = (decoded.bytes * 8) / decoded.seconds / 1000
  console.log(
    `${name}: latency ${decoded.latencyMs.toFixed(1)} ms; clicks off by ${errors.map((ms) => ms.toFixed(2)).join(" ")} ms; ` +
      `${decoded.seconds.toFixed(4)} s of ${decoded.expectedSeconds.toFixed(4)} s; ${kbits.toFixed(1)} kbit/s`,
  )
  if (!errors.every((ms) => Math.abs(ms) <= TOLERANCE_MS)) failures.push(`${name}: a click is not where it was played`)
  if (!(Math.abs(decoded.seconds - decoded.expectedSeconds) <= 0.0005))
    failures.push(`${name}: the file does not end where the take does`)
  // Well above the target says the encoder ignored it; a mostly quiet take comes in under it.
  if (!(kbits <= (BITS_PER_SECOND / 1000) * 1.3)) failures.push(`${name}: ${kbits.toFixed(1)} kbit/s`)
  if (decoded.type !== "audio/ogg;codecs=opus") failures.push(`${name}: the file says it is ${decoded.type}`)
  if (process.env.SHOTS !== undefined)
    writeFileSync(join(process.env.SHOTS, `${name.replaceAll(" ", "")}.ogg`), Buffer.from(decoded.base64, "base64"))
}

/** Clicks at BPM from the start. */
function clicks(seconds: number): Float32Array {
  const signal = noise(seconds * SAMPLE_RATE, 0.001, 11)
  for (let at = 0; at < signal.length; at += BEAT_SECONDS * SAMPLE_RATE) mixClick(signal, Math.round(at), 0.5)
  return signal
}
