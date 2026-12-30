/**
 * Builds the synthetic take fixtures (test/fixtures/takes): the real-take
 * test set's roster, each take rendered by the soundfont renderer with its
 * timing error put in on purpose (scripts/take-fixtures/takes.ts) and graded
 * by the real pipeline. The take is played into `ScorePractice` through
 * Chromium's fake microphone, the practice e2e's click and latency model: the
 * file holds the click as a speaker puts it into the mic, on the same beat
 * grid as the notes, so the session's measured latency cancels the file's
 * phase and a note reads at the error that was mixed in. The report the
 * player sees is saved beside its score and the note of the errors put in,
 * after the checks in checks.ts pass; a take that fails them is retried once.
 *
 * Usage: bun scripts/take-fixtures/run.ts <soundfont.sf2> [take ...]
 * (Pass GeneralUser GS for the line takes; the chord take always uses bundled Sonivox.
 * See ATTRIBUTIONS.md.) It needs /usr/bin/chromium, or
 * CHROMIUM=<path>.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { chromium } from "playwright-core"
import { readPhrase } from "../../src/charts/phrase.ts"
import { type ScoreOnset, scoreClicks, scoreOnsets, scoreRunBars } from "../../src/charts/score-onsets.ts"
import type { ScoreTakeReport } from "../../src/charts/score-report.ts"
import type { Envelope } from "../../src/click/envelope.ts"
import { mix, mixClick, noise, SAMPLE_RATE } from "../../src/click/synth.ts"
import { toWav } from "../click-e2e/wav.ts"
import { exitOnSignal } from "../exit-on-signal.ts"
import { readWav, renderMidi, SONIVOX } from "../soundfont.ts"
import { servePage } from "../serve-page.ts"
import { midiOf, PAD_SECONDS } from "./midi.ts"
import { FIXTURES, saveTake, scoreNote } from "./save.ts"
import { TAKES, type TakeModel } from "./takes.ts"

/** Count-in, run, and what the grading waits past the run's end. */
const TAIL_SECONDS = 2
/**
 * The file's click grid starts this far into the file. The session pairs the
 * click it scheduled for a count-in beat with the file click it hears in the
 * beat's window, and which file click that is depends on when the fake device
 * started the file against the click schedule (observed between 45 and 305 ms
 * across runs). A grid that starts at 0 puts the file's first click on the
 * window's edge: a fast mic open reads the whole take a click early. A lead
 * of 0.35 s centres the window on the observed range, and the measured
 * latency cancels the lead, as it cancels the file's phase.
 */
const LEAD_SECONDS = 0.35
/** Count-in, run, tail, pitch transcription and grading on a slow machine. */
const TAKE_TIMEOUT_MS = 180_000

const [soundfont, ...wanted] = process.argv.slice(2)
if (!soundfont) throw new Error("usage: bun scripts/take-fixtures/run.ts <soundfont.sf2> [take ...]")
const takes = wanted.length === 0 ? TAKES : TAKES.filter((take) => wanted.includes(take.name))
if (takes.length === 0) throw new Error(`no takes named: ${wanted.join(", ")}`)

const scores = new Map(
  [...new Set(TAKES.map((take) => take.score))].map((name) => [
    name,
    readFileSync(join(FIXTURES, `${name}.atex`), "utf8"),
  ]),
)
for (const take of TAKES.filter((take) => !takes.includes(take))) {
  const note = JSON.parse(readFileSync(join(FIXTURES, `${take.name}.note.json`), "utf8"))
  if (note.scoreDigest !== scoreNote(take, scores.get(take.score)!).scoreDigest)
    throw new Error(`${take.name}: score changed; include this take in the rebuild`)
}
const failures: Array<string> = []
const server = await servePage(join(import.meta.dir, "page.tsx"), "Take fixtures", 0)
const origin = `http://localhost:${server.port}`
const dir = mkdtempSync(join(tmpdir(), "gigbag-take-fixtures-"))
exitOnSignal(() => rmSync(dir, { recursive: true, force: true }))

try {
  for (const take of takes) {
    const score = scores.get(take.score)!
    const result = await saveTake(FIXTURES, take, score, () => attempt(take, score))
    if ("problems" in result) {
      failures.push(...result.problems.map((problem) => `${take.name}: ${problem}`))
      continue
    }
    const { report } = result
    const summary = report.whole
    console.log(
      `${take.name}: ${summary.count} played, ${summary.missed} missed, ${summary.extra} extra, ` +
        `mean ${summary.meanMs.toFixed(1)} ms, tight ${summary.bands.tight.toFixed(2)}, ok ${summary.bands.ok.toFixed(2)}`,
    )
    console.log(`  bar pulse: ${report.bars.map((bar) => `${bar.bar + 1}:${Math.round(bar.driftMs)}ms`).join(" ")}`)
  }
} finally {
  server.stop()
  rmSync(dir, { recursive: true, force: true })
}
for (const failure of failures) console.error(`FAIL ${failure}`)
if (failures.length === 0) console.log("ok")
process.exit(failures.length === 0 ? 0 : 1)

async function attempt(take: TakeModel, score: string): Promise<ScoreTakeReport<Envelope> | null> {
  const wav = join(dir, `${take.name}.wav`)
  writeFileSync(wav, toWav(await signalOf(take, score), SAMPLE_RATE))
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
    const pageErrors: Array<string> = []
    page.on("pageerror", (error) => pageErrors.push(error.message))
    await page.goto(`${origin}/?score=${encodeURIComponent(score)}`)
    await page.locator("[data-part=listen]:not([disabled])").click()
    await page
      .waitForFunction(() => (window as unknown as { practice: { done: boolean } }).practice.done === true, null, {
        timeout: TAKE_TIMEOUT_MS,
      })
      .catch(async () => {
        const notice = (await page.textContent("[data-part=notice]").catch(() => null)) ?? "no notice"
        throw new Error(`the take never finished grading (notice: ${notice})`)
      })
    const report = await page.evaluate(
      () => (window as unknown as { practice: { report: ScoreTakeReport<Envelope> | null } }).practice.report,
    )
    const clock = await page.evaluate(
      () => (window as unknown as { practice: { clock: Record<string, number> | null } }).practice.clock,
    )
    if (clock !== null) {
      const ms = (frames: number) => (frames / clock.sampleRate) * 1000
      console.log(
        `  latency ${clock.measuredMs?.toFixed(1) ?? "none"} ms (browser estimate ${clock.reportedMs?.toFixed(1)}), ` +
          `capture starts ${ms(clock.audioStartFrame - clock.firstClickFrame).toFixed(0)} ms from the first click, ` +
          `run starts ${ms(clock.startFrame - clock.firstClickFrame).toFixed(0)} ms after it`,
      )
    }
    if (pageErrors.length > 0) throw new Error(`page errors: ${pageErrors.join("; ")}`)
    if (report !== null)
      console.log(
        `  ${report.notes.length} notes heard, ${
          report.pitch === "timing only"
            ? "timing only"
            : `${report.pitch.filter((pitch) => pitch?.verdict === "right").length} right, ${report.pitch.filter((pitch) => pitch?.verdict === "wrong").length} wrong pitch results`
        }`,
      )
    return report
  } finally {
    await browser.close()
  }
}

/** The take's mic file: the click on the beat grid, the score rendered at the intended times, and a noise floor. */
async function signalOf(take: TakeModel, score: string): Promise<Float32Array> {
  const read = readPhrase(score, null)
  if (!("score" in read)) throw new Error(`${take.name}: ${read.problems.map((p) => p.message).join("; ")}`)
  const run = { track: 0, speed: 1 } as const
  const onsets = scoreOnsets(read.score, run)
  if (onsets.length === 0) throw new Error(`${take.name}: the score has no notes`)
  const clicks = scoreClicks(read.score, run)
  if (clicks === undefined) throw new Error(`${take.name}: the run never plays`)
  const runMs = scoreRunBars(read.score, run).at(-1)!.endMs
  const secondsPerBeat = clicks.countIn.secondsPerBeat
  const seconds = clicks.startSeconds + runMs / 1000 + TAIL_SECONDS

  const signal = noise(Math.ceil(seconds * SAMPLE_RATE), 0.001, 13 + TAKES.indexOf(take))
  for (let beat = 0; beat * secondsPerBeat + LEAD_SECONDS < seconds; beat++)
    mixClick(signal, Math.round((beat * secondsPerBeat + LEAD_SECONDS) * SAMPLE_RATE), 0.5, SAMPLE_RATE)
  const rendered = await renderNotes(onsets, take, 60 / secondsPerBeat)
  mix(signal, rendered, Math.round((clicks.startSeconds + LEAD_SECONDS - PAD_SECONDS) * SAMPLE_RATE), 0.6)
  return signal
}

/** The score's notes at their intended times, rendered dry by the soundfont. */
async function renderNotes(onsets: ReadonlyArray<ScoreOnset>, take: TakeModel, bpm: number): Promise<Float32Array> {
  const scratch = mkdtempSync(join(tmpdir(), "gigbag-take-midi-"))
  try {
    const file = midiOf(onsets, take, bpm)
    const midiPath = join(scratch, "take.mid")
    writeFileSync(midiPath, file.toBinary())
    const wavPath = join(scratch, "take.wav")
    const instrument = take.score === "chords" ? SONIVOX : soundfont
    await renderMidi(midiPath, instrument, wavPath, { dry: true, gain: 1, sampleRate: SAMPLE_RATE })
    return readWav(readFileSync(wavPath))
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}
