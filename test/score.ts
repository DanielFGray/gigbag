/**
 * Scores for the editor tests: how a player's upload reads alphaTex, what a score
 * says and plays, and one fixture song. Test support, not part of the kit.
 */
import { exporter, midi, model, Settings } from "@coderline/alphatab"
import { readPhrase } from "../src/charts/phrase.ts"

/** Reads a score the way a player's upload does, failing the test on bad alphaTex. */
export function scoreOf(tex: string): model.Score {
  const read = readPhrase(tex, null)
  if (!("score" in read)) throw new Error(read.problems.map((p) => p.message).join("; "))
  return read.score
}

/** What a score says and how it plays: its own alphaTex, and the MIDI alphaTab makes of it. */
export function readingOf(score: model.Score): { readonly tex: string; readonly midi: string } {
  const file = new midi.MidiFile()
  new midi.MidiFileGenerator(score, new Settings(), new midi.AlphaSynthMidiFileHandler(file, true)).generate()
  return {
    tex: new exporter.AlphaTexExporter().exportToString(score, new Settings()),
    midi: Buffer.from(file.toBinary()).toString("base64"),
  }
}

/** A score's reading with its JSON, which holds the ids of its notes and which of them are linked. */
export function stateOf(score: model.Score) {
  return { ...readingOf(score), json: model.JsonConverter.scoreToJson(score) }
}

/** A score with two tracks and three bars: two tab bars, then a 3/4 bar. */
export const SONG = `
  \\title "S"
  \\track "Guitar"
  :4 0.6.4 0.5.4 | 1.6.8 3.6.8 | \\ts (3 4) 0.6.4 0.6.4 0.6.4 |
  \\track "Bass"
  \\staff {score} E2.4 D2.4 | G2.8 A2.8 | C3.8 C3.8 C3.8 |
`
