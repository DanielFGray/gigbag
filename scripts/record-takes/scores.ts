/**
 * The scores the recorder offers: gigbag's own test exercises (the .atex files in test/fixtures/soundfont and
 * test/fixtures/pitch), then every extra folder `--scores <dir>` names, read with its subfolders.
 */
import { createHash } from "node:crypto"
import { readdir, stat } from "node:fs/promises"
import { basename, join, resolve } from "node:path"
import { isScoreFile, type ScoreEntry } from "./score-files.ts"

/** A listed score and where its bytes are on disk. The id is opaque to the page; the path stays on the server. */
export type ScoreSource = {
  readonly entry: ScoreEntry
  readonly path: string
}

const FIXTURE_DIRS = [
  join(import.meta.dir, "../../test/fixtures/soundfont"),
  join(import.meta.dir, "../../test/fixtures/pitch"),
]

export async function listScores(extraDirs: ReadonlyArray<string> = []): Promise<ReadonlyArray<ScoreSource>> {
  // By path: folders that overlap list a file once, under the first folder that reaches it.
  const sources = new Map<string, ScoreSource>()
  for (const dir of [...FIXTURE_DIRS, ...extraDirs.map((folder) => resolve(folder))]) {
    const info = await stat(dir).catch(() => null)
    if (info?.isDirectory() !== true) throw new Error(`Scores folder not found: ${dir}`)
    const root = basename(dir)
    for (const rel of await scoreFilesIn(dir)) {
      const path = join(dir, rel)
      if (sources.has(path)) continue
      // The id stands for the file's location, so a list from before a restart never points at another file.
      const id = createHash("sha256").update(path).digest("hex")
      const entry: ScoreEntry = { id, name: basename(rel), label: `${root}/${rel}` }
      sources.set(path, { entry, path })
    }
  }
  return [...sources.values()]
}

/** Relative paths of the score files under `dir`, sorted by folder name and then file name. */
async function scoreFilesIn(dir: string, prefix = ""): Promise<Array<string>> {
  const entries = await readdir(dir, { withFileTypes: true })
  entries.sort((a, b) => a.name.localeCompare(b.name))
  const files: Array<string> = []
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue
    const rel = prefix === "" ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) files.push(...(await scoreFilesIn(join(dir, entry.name), rel)))
    else if (entry.isFile() && isScoreFile(entry.name)) files.push(rel)
  }
  return files
}
