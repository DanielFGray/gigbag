/** The score file kinds the recorder accepts, shared by the page's file picker and the server's folder scan. */
export const SCORE_EXTENSIONS = [".gp", ".gp3", ".gp4", ".gp5", ".gpx", ".xml", ".musicxml", ".mxl", ".tex", ".atex"]

/** The file picker's `accept` value: the score extensions as one comma-separated list. */
export const SCORE_ACCEPT = SCORE_EXTENSIONS.join(",")

/** A score the server offers the page. */
export interface ScoreEntry {
  /** Opaque id the page fetches the score by. */
  readonly id: string
  /** The score file's name, which a take's sidecar records and its saved copy is named after. */
  readonly name: string
  /** The path shown in the list, starting with its folder's name. */
  readonly label: string
}

/** True when `name` has one of the score file extensions the recorder accepts. */
export function isScoreFile(name: string): boolean {
  const lower = name.toLowerCase()
  return SCORE_EXTENSIONS.some((extension) => lower.endsWith(extension))
}
