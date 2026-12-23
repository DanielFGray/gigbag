/**
 * Measures the worked-out chords against scores whose author named them.
 *
 * The reference set is the files under a folder, or listed one to a line in a
 * text file, that name at least two chords over at least half their bars. One
 * file of each song counts: the first of those in a folder whose names differ
 * only in a version number. A named chord sounds until the next one. At every beat from the first name on
 * where both sides have a chord, "root" counts the same root, and "chord" the
 * same root and third (a power chord or a sus chord, on either side, has no
 * third to differ). "changes" is the chords written for each bar: a repeat,
 * and a power chord after a chord on its root, are no change.
 *
 * `--baseline <module>` scores another `inferChords` on the same beats, such
 * as an earlier version of src/charts/score-chords.ts; give it once for each. `--split 0/2` reads
 * every second file from the first, and `--split 1/2` the rest, so constants
 * can be chosen on one half and checked on the other.
 *
 * Usage: bun scripts/checkChords.ts <folder | list.txt> [--baseline path]... [--split k/n]
 */
import { importer, Logger, LogLevel, Settings, type model } from "@coderline/alphatab"
import { Glob } from "bun"
import { readFileSync, statSync } from "node:fs"
import { basename, join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { noteInKey } from "../src/charts/numeral.ts"
import { namedChords, playedBars, unchanged } from "../src/charts/score-chart.ts"
import { beatTicks, inferChords } from "../src/charts/score-chords.ts"
import { spell, type PitchClass } from "../src/charts/spelling.ts"

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { baseline: { type: "string", multiple: true, default: [] }, split: { type: "string", default: "0/1" } },
})
const source = positionals[0]
if (!source) throw new Error("usage: bun scripts/checkChords.ts <folder | list.txt> [--baseline path] [--split k/n]")
const [part, parts] = values.split.split("/").map(Number) as [number, number]
const files = (
  statSync(source).isDirectory()
    ? [...new Glob("**/*.{gp,gp3,gp4,gp5,gpx}").scanSync(source)].map((f) => join(source, f))
    : readFileSync(source, "utf8").split("\n").filter(Boolean)
)
  .sort()
  .filter((_, i) => i % parts === part)

type Infer = typeof inferChords
const methods: ReadonlyArray<readonly [string, Infer]> = [
  ["new", inferChords],
  ...(await Promise.all(
    values.baseline.map(
      async (path) =>
        [basename(path, ".ts"), ((await import(resolve(path))) as { inferChords: Infer }).inferChords] as const,
    ),
  )),
]

/** `quality` is "?" for a chord with no major or minor third. */
type Sounding = { readonly at: number; readonly root: PitchClass; readonly quality: string; readonly name: string }
type Tally = { beats: number; root: number; chord: number; changes: number; bars: number }

const tallies = new Map<string, Tally>()
function tally(meter: string, method: string): Tally {
  const key = `${meter}\t${method}`
  const found = tallies.get(key) ?? { beats: 0, root: 0, chord: 0, changes: 0, bars: 0 }
  tallies.set(key, found)
  return found
}

Logger.logLevel = LogLevel.None
let scores = 0
const songs = new Set<string>()
for (const file of files) {
  const song = file.toLowerCase().replace(/(\s*\((?:ver\.? *)?\d+\)|\s+ver\.? *\d+)?\.\w+$/, "")
  if (songs.has(song)) continue
  let score: model.Score
  try {
    score = importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(readFileSync(file)), new Settings())
  } catch {
    continue
  }
  if (measure(score)) {
    songs.add(song)
    scores++
  }
}
console.log(`reference set: ${scores} scores`)
console.log("meter\tmethod\tbeats\troot %\tchord %\tchanges/bar")
for (const [key, t] of [...tallies].sort((a, b) => a[0].localeCompare(b[0]))) {
  // The reference has changes to count and nothing to agree with.
  const percent = (n: number) => (t.beats === 0 ? "-" : ((100 * n) / t.beats).toFixed(2))
  console.log(`${key}\t${t.beats}\t${percent(t.root)}\t${percent(t.chord)}\t${(t.changes / t.bars).toFixed(3)}`)
}

/** Adds a score to the tallies; false when it is not part of the reference set. */
function measure(score: model.Score): boolean {
  const played = playedBars(score)
  const names = namedChords(score, played)
  if (new Set(names.map((c) => c.name)).size < 2) return false
  const reference: Array<Sounding> = names.flatMap((c) => {
    const s = spell(c.name)
    if (!s) return []
    const quality = s.tones.get(3) === 3 ? "m" : s.tones.get(3) === 4 ? "" : "?"
    return [{ at: c.at, root: s.root, quality, name: c.name }]
  })
  const barsNamed = played.filter((p) => names.some((c) => c.at >= p.at && c.at < p.at + p.bar.calculateDuration()))
  if (reference.length === 0 || barsNamed.length < played.length / 2) return false
  const heard: Array<ReadonlyArray<Sounding>> = methods.map(([, infer]) =>
    infer(score, played).map((c) => ({ ...c, name: noteInKey(c.root, "C") + c.quality })),
  )
  for (const p of played) {
    if (p.at < reference[0]!.at) continue
    const length = p.bar.calculateDuration()
    const meter = `${p.bar.timeSignatureNumerator}/${p.bar.timeSignatureDenominator}`
    const beat = beatTicks(p.bar)
    const groups = ["all", meter]
    for (const group of groups) {
      changesIn(tally(group, "reference"), reference, p.at, length)
      for (const [m, [name]] of methods.entries()) changesIn(tally(group, name), heard[m]!, p.at, length)
    }
    for (let at = p.at; at < p.at + length; at += beat) {
      const truth = soundingAt(reference, at, 0)!
      const guesses = heard.map((chords) => soundingAt(chords, at, p.at))
      // Every method is scored on the same beats.
      if (guesses.some((g) => !g)) continue
      for (const [m, [name]] of methods.entries()) {
        const g = guesses[m]!
        for (const group of groups) {
          const t = tally(group, name)
          t.beats++
          if (g.root !== truth.root) continue
          t.root++
          if (truth.quality === "?" || g.quality === "5" || g.quality === truth.quality) t.chord++
        }
      }
    }
  }
  return true
}

/** The last chord started by `at`, among those from `since` on. */
function soundingAt(chords: ReadonlyArray<Sounding>, at: number, since: number): Sounding | undefined {
  const found = chords[chords.findLastIndex((c) => c.at <= at)]
  return found && found.at >= since ? found : undefined
}

/** Counts a bar and the changes written in it. */
function changesIn(t: Tally, chords: ReadonlyArray<Sounding>, from: number, length: number) {
  t.bars++
  let sounding: Sounding | undefined = soundingAt(chords, from - 1, 0)
  for (const c of chords) {
    if (c.at < from || c.at >= from + length) continue
    if (sounding && unchanged(sounding.name, c.name)) continue
    sounding = c
    t.changes++
  }
}
