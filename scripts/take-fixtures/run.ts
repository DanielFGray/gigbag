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
 * (GeneralUser GS was used for the committed fixtures, as for the soundfont
 * fixture set; see ATTRIBUTIONS.md.) It needs /usr/bin/chromium, or
 * CHROMIUM=<path>.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { midi } from "@coderline/alphatab"
import { chromium } from "playwright-core"
import { readPhrase } from "../../src/charts/phrase.ts"
import { barIndexOf } from "../../src/charts/score-rhythm.ts"
import { type ScoreOnset, scoreClicks, scoreOnsets, scoreRunBars } from "../../src/charts/score-onsets.ts"
import type { ScoreTakeReport } from "../../src/charts/score-report.ts"
import type { Envelope } from "../../src/click/envelope.ts"
import { mix, mixClick, noise, SAMPLE_RATE } from "../../src/click/synth.ts"
import { toWav } from "../click-e2e/wav.ts"
import { readWav, renderMidi } from "../soundfont.ts"
import { servePage } from "../serve-page.ts"
import { checkReport } from "./checks.ts"
import { SCORES } from "./scores.ts"
import { TAKES, type TakeModel } from "./takes.ts"

const FIXTURES = join(import.meta.dir, "../../test/fixtures/takes")
/** Count-in, run, and what the grading waits past the run's end. */
const TAIL_SECONDS = 2
/** Silence before the run's first beat in the rendered MIDI, so the first note can be early. */
const PAD_SECONDS = 1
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
const TICKS_PER_QUARTER = 960

const [soundfont, ...wanted] = process.argv.slice(2)
if (!soundfont) throw new Error("usage: bun scripts/take-fixtures/run.ts <soundfont.sf2> [take ...]")
const takes = wanted.length === 0 ? TAKES : TAKES.filter((take) => wanted.includes(take.name))
if (takes.length === 0) throw new Error(`no takes named: ${wanted.join(", ")}`)

const failures: Array<string> = []
const server = await servePage(join(import.meta.dir, "page.tsx"), "Take fixtures", 0)
const origin = `http://localhost:${server.port}`
const dir = mkdtempSync(join(tmpdir(), "gigbag-take-fixtures-"))
mkdirSync(FIXTURES, { recursive: true })

try {
  for (const take of takes) {
    const { report, problems } = await grade(take)
    if (report === null) {
      failures.push(`${take.name}: the pipeline graded neither attempt`)
      continue
    }
    for (const problem of problems) failures.push(`${take.name}: ${problem}`)
    writeFileSync(join(FIXTURES, `${take.name}.report.json`), `${JSON.stringify(report, null, 2)}\n`)
    writeFileSync(
      join(FIXTURES, `${take.name}.note.json`),
      `${JSON.stringify({ take: take.name, score: `${take.score}.atex`, intended: take.intended }, null, 2)}\n`,
    )
    writeFileSync(join(FIXTURES, `${take.score}.atex`), `${SCORES[take.score]}\n`)
    const summary = report.whole
    console.log(
      `${take.name}: ${summary.count} played, ${summary.missed} missed, ${summary.extra} extra, ` +
        `mean ${summary.meanMs.toFixed(1)} ms, tight ${summary.bands.tight.toFixed(2)}, ok ${summary.bands.ok.toFixed(2)}` +
        (problems.length === 0 ? "" : ` — CHECK FAILED: ${problems[0]}`),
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

/** The take's report, graded by `ScorePractice` in Chromium. Retries once when the pipeline grades nothing or the checks fail. */
async function grade(
  take: TakeModel,
): Promise<{ report: ScoreTakeReport<Envelope> | null; problems: ReadonlyArray<string> }> {
  let report = await attempt(take)
  let problems = report === null ? [] : checkReport(take, report)
  if (report === null || problems.length > 0) {
    failures.push(`${take.name}: ${report === null ? "first attempt failed, retrying" : "checks failed, retrying"}`)
    const second = await attempt(take)
    if (second !== null) {
      report = second
      problems = checkReport(take, second)
    }
  }
  return { report, problems }
}

async function attempt(take: TakeModel): Promise<ScoreTakeReport<Envelope> | null> {
  const wav = join(dir, `${take.name}.wav`)
  writeFileSync(wav, toWav(await signalOf(take), SAMPLE_RATE))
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
    page.on("pageerror", (error) => failures.push(`${take.name}: page error: ${error.message}`))
    await page.goto(`${origin}/?score=${take.score}`)
    await page.locator("[data-part=listen]:not([disabled])").click()
    await page
      .waitForFunction(() => (window as unknown as { practice: { done: boolean } }).practice.done === true, null, {
        timeout: TAKE_TIMEOUT_MS,
      })
      .catch(async () => {
        const notice = (await page.textContent("[data-part=notice]").catch(() => null)) ?? "no notice"
        failures.push(`${take.name}: the take never finished grading (notice: ${notice})`)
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
    if (report !== null)
      console.log(
        `  ${report.notes.length} notes heard, ${
          report.pitch === "timing only" ? "timing only" : `${report.pitch.length} pitch results`
        }`,
      )
    return report
  } finally {
    await browser.close()
  }
}

/** The take's mic file: the click on the beat grid, the score rendered at the intended times, and a noise floor. */
async function signalOf(take: TakeModel): Promise<Float32Array> {
  const read = readPhrase(SCORES[take.score], null)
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
    const file = new midi.MidiFile()
    file.format = midi.MidiFileFormat.SingleTrackMultiChannel
    file.division = TICKS_PER_QUARTER
    const tickOf = (ms: number) => Math.round((ms * bpm * TICKS_PER_QUARTER) / 60_000)
    file.addEvent(new midi.TempoChangeEvent(0, 60_000_000 / bpm))
    file.addEvent(new midi.ProgramChangeEvent(0, 0, 0, 27))
    let end = 0
    for (const onset of onsets) {
      const shift = take.shiftMs(onset, barIndexOf(onset))
      if (shift === null) continue
      // The run starts PAD_SECONDS into the render, so a first note played early is still in it.
      const at = PAD_SECONDS * 1000 + onset.atMs + shift
      for (const key of onset.pitches) {
        file.addEvent(new midi.NoteOnEvent(0, tickOf(at), 0, key, 100))
        file.addEvent(new midi.NoteOffEvent(0, tickOf(at + onset.durationMs), 0, key, 0))
      }
      end = Math.max(end, tickOf(at + onset.durationMs))
    }
    file.addEvent(new midi.EndOfTrackEvent(0, end + TICKS_PER_QUARTER))
    const midiPath = join(scratch, "take.mid")
    writeFileSync(midiPath, file.toBinary())
    const wavPath = join(scratch, "take.wav")
    await renderMidi(midiPath, soundfont, wavPath, { dry: true, gain: 1, sampleRate: SAMPLE_RATE })
    return readWav(readFileSync(wavPath))
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}
