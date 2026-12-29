/**
 * Checks what alphaTab's exporters lose: loads each score file, exports it to
 * GP7 and to alphaTex, reloads the export and compares the MIDI events alphaTab
 * generates for the two scores. Event lists are compared, not SMF bytes: SMF1
 * cannot hold per-note bends.
 *
 *   bun scripts/checkRoundTrip.ts <file or folder>... [--show] [--alphatab <alphaTab.mjs>] [--against <alphaTab.mjs>]
 *
 * A folder is read without its subfolders. `--show` prints the first differing
 * events of each changed file. `--alphatab` runs the check against a built
 * fork in place of the installed package.
 *
 * A round trip loads both sides with one build, so it cannot see a loader that
 * drops data. `--against <older alphaTab.mjs>` also lists how the events of each
 * original file differ between that build and this one. Such differences may be
 * intended, so they do not change the exit code: read them.
 *
 * Exits 1 when a GP6 or GP7 file (told by its bytes, not its name) changes
 * through GP7, or any file changes or fails to reload through alphaTex.
 */
import { readdirSync, readFileSync, statSync } from "node:fs"
import { extname, join, resolve } from "node:path"
import { parseArgs } from "node:util"
import type * as AlphaTab from "@coderline/alphatab"
import { scoreFormat } from "../src/charts/score-file.ts"

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { show: { type: "boolean" }, alphatab: { type: "string" }, against: { type: "string" } },
})
const alphaTab: typeof AlphaTab = await import(values.alphatab ? resolve(values.alphatab) : "@coderline/alphatab")
const { exporter, importer, midi, Settings } = alphaTab
const previous: typeof AlphaTab | undefined = values.against ? await import(resolve(values.against)) : undefined
// Loading a file logs every unsupported feature.
for (const build of [alphaTab, previous]) if (build) build.Logger.logLevel = build.LogLevel.None

const EXTENSIONS = [".gp3", ".gp4", ".gp5", ".gpx", ".gp"]

/** One MIDI event as text, so event lists compare as multisets. */
type Line = { readonly kind: string; readonly text: string }

function eventsOf(score: AlphaTab.model.Score, build = alphaTab): AlphaTab.midi.MidiEvent[] {
  const file = new build.midi.MidiFile()
  const handler = new build.midi.AlphaSynthMidiFileHandler(file, false)
  new build.midi.MidiFileGenerator(score, new build.Settings(), handler).generate()
  return file.events
}

/** `midi` is the namespace of the build that made the event: its classes tell the kinds apart. */
function describe(event: AlphaTab.midi.MidiEvent, { midi } = alphaTab): Line {
  const at = `track ${event.track} tick ${event.tick}`
  const line = (kind: string, rest: string) => ({ kind, text: `${at} ${kind} ${rest}` })
  if (event instanceof midi.NoteOnEvent)
    return line("noteOn", `ch ${event.channel} key ${event.noteKey} vel ${event.noteVelocity}`)
  if (event instanceof midi.NoteOffEvent) return line("noteOff", `ch ${event.channel} key ${event.noteKey}`)
  if (event instanceof midi.ControlChangeEvent)
    return line(`control ${event.controller}`, `ch ${event.channel} value ${event.value}`)
  if (event instanceof midi.ProgramChangeEvent) return line("program", `ch ${event.channel} program ${event.program}`)
  if (event instanceof midi.TempoChangeEvent) return line("tempo", `${event.beatsPerMinute}`)
  if (event instanceof midi.TimeSignatureEvent)
    return line("timeSignature", `${event.numerator}/${2 ** event.denominatorIndex}`)
  if (event instanceof midi.PitchBendEvent) return line("pitchBend", `ch ${event.channel} value ${event.value}`)
  if (event instanceof midi.NoteBendEvent)
    return line("noteBend", `ch ${event.channel} key ${event.noteKey} value ${event.value}`)
  if (event instanceof midi.AlphaTabRestEvent) return line("rest", `ch ${event.channel}`)
  return line(midi.MidiEventType[event.type]!, "")
}

/** Each note's start, key, velocity and, with `lengths`, how long it sounds. */
function notesOf(events: ReadonlyArray<AlphaTab.midi.MidiEvent>, lengths: boolean): string[] {
  const open = new Map<string, number[]>()
  const notes: { start: number; key: number; velocity: number; length: number }[] = []
  for (const event of events) {
    if (event instanceof midi.NoteOnEvent) {
      const id = `${event.channel}:${event.noteKey}`
      const starts = open.get(id) ?? []
      starts.push(notes.length)
      open.set(id, starts)
      notes.push({ start: event.tick, key: event.noteKey, velocity: event.noteVelocity, length: 0 })
    } else if (event instanceof midi.NoteOffEvent) {
      const index = open.get(`${event.channel}:${event.noteKey}`)?.shift()
      if (index !== undefined) notes[index]!.length = event.tick - notes[index]!.start
    }
  }
  return notes.map((n) => `tick ${n.start} key ${n.key} vel ${n.velocity}${lengths ? ` length ${n.length}` : ""}`)
}

/** The lines only one of the two lists has, prefixed `-` (lost) or `+` (added). */
function differences(before: ReadonlyArray<string>, after: ReadonlyArray<string>): string[] {
  const counts = new Map<string, number>()
  for (const line of before) counts.set(line, (counts.get(line) ?? 0) + 1)
  for (const line of after) counts.set(line, (counts.get(line) ?? 0) - 1)
  return [...counts].flatMap(([line, n]) => (n === 0 ? [] : [`${n > 0 ? "-" : "+"} ${line}`]))
}

type Result =
  | { readonly failed: string }
  | {
      readonly all: ReadonlyArray<string>
      readonly notes: boolean
      readonly lengths: boolean
      readonly kinds: ReadonlySet<string>
    }

function compare(before: ReadonlyArray<AlphaTab.midi.MidiEvent>, reload: () => AlphaTab.model.Score): Result {
  let after: AlphaTab.midi.MidiEvent[]
  try {
    after = eventsOf(reload())
  } catch (error) {
    return { failed: error instanceof Error ? error.message : String(error) }
  }
  const lines = [before.map((e) => describe(e)), after.map((e) => describe(e))] as const
  const all = differences(
    lines[0].map((l) => l.text),
    lines[1].map((l) => l.text),
  )
  const changed = new Set(all.map((d) => d.slice(2)))
  return {
    all,
    notes: differences(notesOf(before, false), notesOf(after, false)).length > 0,
    lengths: differences(notesOf(before, true), notesOf(after, true)).length > 0,
    kinds: new Set(
      lines
        .flat()
        .filter((l) => changed.has(l.text))
        .map((l) => l.kind),
    ),
  }
}

const FORMATS = {
  gp7: (score: AlphaTab.model.Score) => {
    const bytes = new exporter.Gp7Exporter().export(score, new Settings())
    return () => importer.ScoreLoader.loadScoreFromBytes(bytes, new Settings())
  },
  alphaTex: (score: AlphaTab.model.Score) => {
    const tex = new exporter.AlphaTexExporter().exportToString(score, new Settings())
    return () => {
      const reader = new importer.AlphaTexImporter()
      reader.initFromString(tex, new Settings())
      return reader.readScore()
    }
  },
}
type Format = keyof typeof FORMATS

const files = positionals.flatMap((path) =>
  statSync(path).isDirectory()
    ? readdirSync(path, { withFileTypes: true })
        .filter((f) => f.isFile() && EXTENSIONS.includes(extname(f.name).toLowerCase()))
        .map((f) => join(path, f.name))
        .sort()
    : [path],
)
if (files.length === 0) throw new Error("no score files: pass Guitar Pro files or folders of them")

const results: { file: string; format: Format; result: Result; gated: boolean }[] = []
const unreadable: string[] = []
const loaded: { file: string; lines: string[] }[] = []
for (const file of files) {
  const bytes = new Uint8Array(readFileSync(file))
  // GP6 and GP7/8 files must also survive GP7 export unchanged.
  const gp6or7 = scoreFormat(bytes) === "gpx" || scoreFormat(bytes) === "gp7"
  let score: AlphaTab.model.Score
  let before: AlphaTab.midi.MidiEvent[]
  try {
    score = importer.ScoreLoader.loadScoreFromBytes(bytes, new Settings())
    before = eventsOf(score)
  } catch (error) {
    unreadable.push(`${file}: ${error instanceof Error ? error.message : String(error)}`)
    continue
  }
  if (previous) {
    const old = previous.importer.ScoreLoader.loadScoreFromBytes(bytes, new previous.Settings())
    const lines = differences(
      eventsOf(old, previous).map((e) => describe(e, previous).text),
      before.map((e) => describe(e).text),
    )
    if (lines.length > 0) loaded.push({ file, lines })
  }
  for (const format of Object.keys(FORMATS) as Format[]) {
    let result: Result
    try {
      result = compare(before, FORMATS[format](score))
    } catch (error) {
      result = { failed: `export: ${error instanceof Error ? error.message : String(error)}` }
    }
    results.push({ file, format, result, gated: format === "alphaTex" || gp6or7 })
  }
}

console.log(`${files.length} files, ${unreadable.length} unreadable`)
for (const line of unreadable) console.log(`  ${line}`)
for (const format of Object.keys(FORMATS) as Format[]) {
  const of = results.filter((r) => r.format === format)
  const read = of.flatMap((r) => ("failed" in r.result ? [] : [r.result]))
  console.log(
    `${format}: any change ${read.filter((r) => r.all.length > 0).length}, ` +
      `notes (tick, key, velocity) ${read.filter((r) => r.notes).length}, ` +
      `note lengths ${read.filter((r) => r.lengths).length}, ` +
      `failed ${of.length - read.length}`,
  )
  const byKind = new Map<string, number>()
  for (const r of read) for (const kind of r.kinds) byKind.set(kind, (byKind.get(kind) ?? 0) + 1)
  for (const [kind, n] of [...byKind].sort((a, b) => b[1] - a[1])) console.log(`  ${kind}: ${n}`)
}

let broken = 0
for (const { file, format, result, gated } of results) {
  const changed = "failed" in result || result.all.length > 0
  if (changed && gated) broken++
  if (!changed || !values.show) continue
  console.log(`\n${format} ${file}`)
  if ("failed" in result) console.log(`  failed: ${result.failed}`)
  else for (const line of result.all.slice(0, 12)) console.log(`  ${line}`)
}
console.log(`${broken} gated round trips changed`)

if (previous) {
  console.log(`\nloaded differently than by ${values.against}: ${loaded.length} files`)
  // `- noteOff` is an event only the older build makes, `+ noteOff` one only this build makes.
  const kindOf = (line: string) => `${line[0]} ${/ tick \d+ (.+?)(?: ch | \d|$)/.exec(line)![1]}`
  const kinds = new Map<string, { events: number; files: Set<string> }>()
  for (const { file, lines } of loaded)
    for (const line of lines) {
      const kind = kinds.get(kindOf(line)) ?? { events: 0, files: new Set() }
      kind.events++
      kind.files.add(file)
      kinds.set(kindOf(line), kind)
    }
  for (const [name, { events, files }] of [...kinds].sort(([a], [b]) => a.localeCompare(b)))
    console.log(`  ${name}: ${events} in ${files.size} files`)
  if (values.show)
    for (const { file, lines } of loaded) {
      console.log(`\nagainst ${file}`)
      for (const line of lines) console.log(`  ${line}`)
    }
}
process.exitCode = broken > 0 ? 1 : 0
