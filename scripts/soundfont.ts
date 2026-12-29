/** Renders MIDI through fluidsynth with a SoundFont, and reads the WAV renders. */

import { join } from "node:path"

/** The bundled SoundFont used for strummed chord fixtures. */
export const SONIVOX = join(import.meta.dir, "../node_modules/@coderline/alphatab/dist/soundfont/sonivox.sf2")

/** Sample rate of the renders the onset check and fixture set use. */
export const SAMPLE_RATE = 44100

export type RenderOptions = {
  /** Turn fluidsynth's reverb and chorus off. */
  readonly dry?: boolean
  /** Master gain; fluidsynth's default when omitted. */
  readonly gain?: number
  readonly sampleRate?: number
}

/**
 * Renders a MIDI file to a 16-bit PCM WAV at `out` with fluidsynth and
 * `soundfont`. Throws with fluidsynth's exit code and stderr on failure.
 */
export async function renderMidi(
  midi: string,
  soundfont: string,
  out: string,
  options: RenderOptions = {},
): Promise<void> {
  const effects = options.dry ? ["-R", "0", "-C", "0"] : []
  const gain = options.gain === undefined ? [] : ["-g", String(options.gain)]
  const run = Bun.spawn(
    [
      "fluidsynth",
      "-ni",
      "-F",
      out,
      "-T",
      "wav",
      "-O",
      "s16",
      "-r",
      String(options.sampleRate ?? SAMPLE_RATE),
      ...effects,
      ...gain,
      soundfont,
      midi,
    ],
    { stdout: "ignore", stderr: "pipe" },
  )
  const code = await run.exited
  if (code !== 0)
    throw new Error(`fluidsynth failed on ${midi} (exit ${code}): ${await new Response(run.stderr).text()}`)
}

/** The samples of a 16-bit PCM WAV file, with its channels averaged. */
export function readWav(bytes: Uint8Array): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let channels = 1
  for (let pos = 12; pos < bytes.length;) {
    const id = String.fromCharCode(...bytes.subarray(pos, pos + 4))
    const size = view.getUint32(pos + 4, true)
    if (id === "fmt ") channels = view.getUint16(pos + 10, true)
    if (id === "data") {
      return Float32Array.from({ length: size / 2 / channels }, (_, i) => {
        let sum = 0
        for (let c = 0; c < channels; c++) sum += view.getInt16(pos + 8 + (i * channels + c) * 2, true)
        return sum / channels / 32768
      })
    }
    pos += 8 + size + (size % 2)
  }
  throw new Error("no data chunk in WAV")
}
