/**
 * The synthetic take fixtures (test/fixtures/takes, built by
 * scripts/take-fixtures/run.ts): each saved report must show the timing
 * errors its note declares, so the set stays ground truth for comparing
 * timing views with no microphone. The checks are the builder's own
 * (scripts/take-fixtures/checks.ts), which the build ran before saving; here
 * they guard the committed files against a rebuild with a broken pipeline.
 */
import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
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
      }
      expect(note.take).toBe(take.name)
      expect(note.score).toBe(`${take.score}.atex`)
      expect(note.intended).toBe(take.intended)

      // The report was graded over the score beside it: the same written onsets.
      const read = readPhrase(readFileSync(join(DIR, note.score), "utf8"), null)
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
