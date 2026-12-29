/**
 * The synthetic take fixtures (test/fixtures/takes, built by
 * scripts/take-fixtures/run.ts): each saved report must show the timing
 * errors its note declares, so the set stays ground truth for comparing
 * timing views with no microphone. The checks are the builder's own
 * (scripts/take-fixtures/checks.ts), which the build ran before saving; here
 * they guard the committed files against a rebuild with a broken pipeline.
 */
import { describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { midi } from "@coderline/alphatab"
import { midiOf } from "../../scripts/take-fixtures/midi.ts"
import { saveTake } from "../../scripts/take-fixtures/save.ts"
import { checkReport } from "../../scripts/take-fixtures/checks.ts"
import { TAKES } from "../../scripts/take-fixtures/takes.ts"
import type { Envelope } from "../click/envelope.ts"
import { readPhrase } from "./phrase.ts"
import { scoreOnsets } from "./score-onsets.ts"
import type { ScoreTakeReport } from "./score-report.ts"
import { takeBars } from "./take-bars.ts"

const DIR = join(import.meta.dir, "../../test/fixtures/takes")

describe("take fixtures", () => {
  for (const take of TAKES) {
    test(`${take.name} shows its intended errors`, () => {
      const report = JSON.parse(
        readFileSync(join(DIR, `${take.name}.report.json`), "utf8"),
      ) as ScoreTakeReport<Envelope>
      const note = JSON.parse(readFileSync(join(DIR, `${take.name}.note.json`), "utf8")) as {
        take: string
        score: string
        intended: string
        scoreDigest: string
      }
      expect(note.take).toBe(take.name)
      expect(note.score).toBe(`${take.score}.atex`)
      expect(note.intended).toBe(take.intended)

      // The report was graded over the score beside it: the same written onsets.
      const score = readFileSync(join(DIR, note.score), "utf8")
      expect(note.scoreDigest).toBe(createHash("sha256").update(score).digest("hex"))
      const read = readPhrase(score, null)
      if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
      const written = scoreOnsets(read.score, { track: 0, speed: 1 })
      expect(written.map((onset) => onset.atMs)).toEqual(report.onsets.map((onset) => onset.atMs))

      // The views draw a report laid out against its score: every onset reaches a bar.
      const bars = takeBars(read.score, report)
      expect(bars.reduce((sum, bar) => sum + bar.onsets.length, 0)).toBe(report.onsets.length)

      const problems = checkReport(take, report)
      expect(problems).toEqual([])
    })
  }
})

test("the soundfont receives successive string attacks for every strum", () => {
  const take = TAKES.find((take) => take.name === "strummed-chords")!
  const read = readPhrase(readFileSync(join(DIR, "chords.atex"), "utf8"), null)
  if (!("score" in read)) throw new Error("chord score did not parse")
  const onsets = scoreOnsets(read.score, { track: 0, speed: 1 })
  const file = midiOf(onsets, take, 90)
  const attacks = file.events.filter((event) => event instanceof midi.NoteOnEvent)
  expect(attacks).toHaveLength(42)
  let index = 0
  for (const onset of onsets) {
    const strum = attacks.slice(index, index + onset.pitches.length)
    expect(strum.map((event) => event.noteKey)).toEqual([...onset.pitches])
    expect(strum.map((event) => event.tick)).toEqual(
      onset.pitches.map((_, string) => Math.round((1030 + onset.atMs + string * 8) * 1.44)),
    )
    index += strum.length
  }
})

test("a retry saves the passing report, and exhaustion preserves the previous files", async () => {
  const take = TAKES.find((take) => take.name === "clean")!
  const score = readFileSync(join(DIR, "line.atex"), "utf8")
  const good = JSON.parse(readFileSync(join(DIR, "clean.report.json"), "utf8")) as ScoreTakeReport<Envelope>
  const bad = { ...good, whole: { ...good.whole, extra: 1 } }
  const dir = mkdtempSync(join(tmpdir(), "gigbag-save-test-"))
  try {
    const reportPath = join(dir, "clean.report.json")
    const notePath = join(dir, "clean.note.json")
    writeFileSync(reportPath, "previous report")
    writeFileSync(notePath, "previous note")
    const attempts = [bad, good]
    expect(
      await saveTake(dir, take, score, async () => {
        expect(readFileSync(reportPath, "utf8")).toBe("previous report")
        expect(readFileSync(notePath, "utf8")).toBe("previous note")
        return attempts.shift()!
      }),
    ).toEqual({ report: good })
    expect(attempts).toHaveLength(0)
    expect(JSON.parse(readFileSync(reportPath, "utf8"))).toEqual(good)
    const savedNote = readFileSync(notePath, "utf8")
    expect(JSON.parse(savedNote).intended).toBe(take.intended)
    for (const second of [bad, null]) {
      const failed = [bad, second]
      const result = await saveTake(dir, take, score, async () => failed.shift()!)
      expect("problems" in result).toBe(true)
      expect(JSON.parse(readFileSync(reportPath, "utf8"))).toEqual(good)
      expect(readFileSync(notePath, "utf8")).toBe(savedNote)
    }
    let calls = 0
    expect(
      await saveTake(dir, take, score, async () => {
        if (calls++ === 0) throw new Error("timeout")
        return good
      }),
    ).toEqual({ report: good })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
