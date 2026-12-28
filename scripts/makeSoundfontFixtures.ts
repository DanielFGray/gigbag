/**
 * Renders a fixture set from its alphaTex sources: `soundfont` (guitar clips
 * for the SoundFont tests, the default) or `pitch` (guitar and piano takes for
 * pitch tracking).
 *
 * Each `<name>.atex` in test/fixtures/<set> is read by alphaTab, generated into
 * a MIDI file, and rendered dry by fluidsynth with a SoundFont at 44.1 kHz. The
 * render is mixed to mono, trimmed after its last audible sample plus a short
 * tail, and written beside the source as `<name>.wav`.
 *
 * Usage: bun scripts/makeSoundfontFixtures.ts <soundfont.sf2> [soundfont|pitch]
 * (GeneralUser GS was used for the committed clips except pitch/chords,
 * which always uses alphaTab’s bundled Sonivox; see ATTRIBUTIONS.md.)
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { midi } from "@coderline/alphatab"
import { readPhrase } from "../src/charts/phrase.ts"
import { readWav, renderMidi, SAMPLE_RATE } from "./soundfont.ts"

/** Sound quieter than this is trailing silence, not the clip. */
const SILENCE = 1e-4
/** Silence kept after the last audible sample so a release is not clipped abruptly. */
const TAIL_SECONDS = 0.05

const [soundfont, set = "soundfont"] = process.argv.slice(2)
if (!soundfont) throw new Error("usage: bun scripts/makeSoundfontFixtures.ts <soundfont.sf2> [soundfont|pitch]")
const FIXTURES = join(import.meta.dir, "../test/fixtures", set)

const scratch = mkdtempSync(join(tmpdir(), `${set}-fixtures-`))
try {
  const names = readdirSync(FIXTURES)
    .filter((file) => file.endsWith(".atex"))
    .map((file) => file.slice(0, -".atex".length))
    .sort()
  for (const name of names) {
    const tex = readFileSync(join(FIXTURES, `${name}.atex`), "utf8")
    const midiPath = join(scratch, `${name}.mid`)
    writeFileSync(midiPath, midiOf(tex))
    const wavPath = join(scratch, `${name}.wav`)
    const instrument =
      set === "pitch" && name === "chords"
        ? join(import.meta.dir, "../node_modules/@coderline/alphatab/dist/soundfont/sonivox.sf2")
        : soundfont
    await renderMidi(midiPath, instrument, wavPath, { dry: true, gain: 1, sampleRate: SAMPLE_RATE })
    const audio = trim(readWav(readFileSync(wavPath)))
    const bytes = monoWav(audio, SAMPLE_RATE)
    writeFileSync(join(FIXTURES, `${name}.wav`), bytes)
    console.log(`${name}: ${(audio.length / SAMPLE_RATE).toFixed(2)} s, ${bytes.length} bytes`)
  }
} finally {
  rmSync(scratch, { recursive: true, force: true })
}

/** alphaTab's MIDI file for an alphaTex score. */
function midiOf(tex: string): Uint8Array {
  const read = readPhrase(tex, null)
  if (!("score" in read))
    throw new Error(
      `alphaTex did not read: ${read.problems.map((p) => `${p.line}:${p.column} ${p.message}`).join("; ")}`,
    )
  const file = new midi.MidiFile()
  file.format = midi.MidiFileFormat.MultiTrack
  new midi.MidiFileGenerator(read.score, null, new midi.AlphaSynthMidiFileHandler(file, true)).generate()
  return file.toBinary()
}

/** The render up to its last audible sample, plus TAIL_SECONDS of silence. */
function trim(samples: Float32Array): Float32Array {
  let last = samples.length - 1
  while (last >= 0 && Math.abs(samples[last]!) < SILENCE) last--
  if (last < 0) throw new Error("the render is silent")
  return samples.slice(0, Math.min(samples.length, last + 1 + Math.round(TAIL_SECONDS * SAMPLE_RATE)))
}

/** A mono 16-bit PCM WAV file. */
function monoWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2)
  const view = new DataView(bytes.buffer)
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i)
  }
  text(0, "RIFF")
  view.setUint32(4, bytes.length - 8, true)
  text(8, "WAVE")
  text(12, "fmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, "data")
  view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]!))
    view.setInt16(44 + i * 2, Math.round(x * 32767), true)
  }
  return bytes
}
