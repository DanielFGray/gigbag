/**
 * Opening a score file for the editor and saving it again through alphaTab's
 * exporters: alphaTex stays alphaTex, and any other file alphaTab reads (Guitar
 * Pro 3 to 7, MusicXML) is saved as a Guitar Pro 7 file.
 */
import { exporter, importer, Settings, type model } from "@coderline/alphatab"

export type SaveFormat = "alphatex" | "gp7"

export interface OpenScore {
  readonly score: model.Score
  readonly format: SaveFormat
}

export interface SavedScore {
  /** The file's name, with the extension of its format. */
  readonly name: string
  readonly bytes: Uint8Array<ArrayBuffer>
}

const ALPHATEX_NAME = /\.(alphatex|atex|tex)$/i

/** Reads a score file, by its name and content. Throws when alphaTab cannot read it. */
export function openScore(name: string, bytes: Uint8Array): OpenScore {
  if (ALPHATEX_NAME.test(name)) {
    const score = importer.ScoreLoader.loadAlphaTex(new TextDecoder().decode(bytes), new Settings())
    return { score, format: "alphatex" }
  }
  return { score: importer.ScoreLoader.loadScoreFromBytes(bytes, new Settings()), format: "gp7" }
}

/** The score as a file of `format`, named after the file it was opened from. */
export function saveScore(score: model.Score, format: SaveFormat, openedName: string): SavedScore {
  const stem = openedName.replace(/\.[^.]*$/, "") || "score"
  if (format === "gp7") {
    return { name: `${stem}.gp`, bytes: new Uint8Array(new exporter.Gp7Exporter().export(score, new Settings())) }
  }
  const text = new exporter.AlphaTexExporter().exportToString(score, new Settings())
  return { name: `${stem}.alphatex`, bytes: new TextEncoder().encode(text) }
}
