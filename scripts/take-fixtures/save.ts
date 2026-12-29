import { createHash } from "node:crypto"
import { writeFileSync } from "node:fs"
import { join } from "node:path"
import type { ScoreTakeReport } from "../../src/charts/score-report.ts"
import type { Envelope } from "../../src/click/envelope.ts"
import { checkReport } from "./checks.ts"
import type { TakeModel } from "./takes.ts"

export const FIXTURES = join(import.meta.dir, "../../test/fixtures/takes")

export function scoreNote(take: TakeModel, score: string) {
  return {
    take: take.name,
    score: `${take.score}.atex`,
    scoreDigest: createHash("sha256").update(score).digest("hex"),
    intended: take.intended,
  }
}

type Report = ScoreTakeReport<Envelope>

/** Grade up to twice; publish only a report that passes its intended-error checks. */
export async function saveTake(
  directory: string,
  take: TakeModel,
  score: string,
  attempt: () => Promise<Report | null>,
): Promise<{ report: Report } | { problems: ReadonlyArray<string> }> {
  let problems: ReadonlyArray<string> = []
  for (let run = 0; run < 2; run++) {
    const report = await attempt().catch((error: unknown) => {
      console.error(error)
      return null
    })
    problems = report === null ? ["pipeline did not grade the take"] : checkReport(take, report)
    if (report !== null && problems.length === 0) {
      writeFileSync(join(directory, `${take.name}.report.json`), `${JSON.stringify(report, null, 2)}\n`)
      writeFileSync(join(directory, `${take.name}.note.json`), `${JSON.stringify(scoreNote(take, score), null, 2)}\n`)
      return { report }
    }
    if (run === 0) console.log(`${take.name}: ${problems.join("; ")}; retrying`)
  }
  return { problems }
}
