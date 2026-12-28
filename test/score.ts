/**
 * Scores for the editor tests: how a player's upload reads alphaTex, the score
 * as its own alphaTex, and one fixture song. Test support, not part of the kit.
 */
import { exporter, Settings, type model } from "@coderline/alphatab"
import { readPhrase } from "../src/charts/phrase.ts"

/** Reads a score the way a player's upload does, failing the test on bad alphaTex. */
export function scoreOf(tex: string): model.Score {
  const read = readPhrase(tex, null)
  if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
  return read.score
}

/** The score as its own alphaTex: the byte-level proof that an edit round-trips. */
export function texOf(score: model.Score): string {
  return new exporter.AlphaTexExporter().exportToString(score, new Settings())
}

/** A score with two tracks and three bars: two tab bars, then a 3/4 bar. */
export const SONG = `
  \\title "S"
  \\track "Guitar"
  :4 0.6.4 0.5.4 | 1.6.8 3.6.8 | \\ts (3 4) 0.6.4 0.6.4 0.6.4 |
  \\track "Bass"
  \\staff {score} E2.4 D2.4 | G2.8 A2.8 | C3.8 C3.8 C3.8 |
`
