/**
 * The page `opus.ts` drives. `recordTake` records a take through the mic, `syntheticTake` makes one at a rate the
 * fake mic does not run at; both encode it with `encodeOpus`, decode the file as a player would, and report where
 * its clicks are.
 */
import { Effect, Stream } from "effect"
import { pcmWav } from "../../src/charts/take-pitch.ts"
import { steadyClicks } from "../../src/click/clicks.ts"
import { clickTrack } from "../../src/click/engine.ts"
import { encodeOpus } from "../../src/click/opus.ts"
import { type RecordedTake, TakeRecorder } from "../../src/click/recording.ts"
import { mixClick, noise } from "../../src/click/synth.ts"

export interface Decoded {
  readonly type: string
  readonly bytes: number
  /** Seconds of audio the decoder gives. */
  readonly seconds: number
  /** Seconds the take holds from the report's time zero. */
  readonly expectedSeconds: number
  readonly latencyMs: number
  /** For each asked time, the click's onset within 100 ms of it, in seconds. */
  readonly onsets: ReadonlyArray<number>
  /** The file, for the runner to save. */
  readonly base64: string
}

const decode = async (take: RecordedTake, around: ReadonlyArray<number>): Promise<Decoded> => {
  const opus = await Effect.runPromise(encodeOpus(take))
  const bytes = new Uint8Array(await opus.arrayBuffer())
  const audio = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(bytes.slice().buffer)
  const samples = audio.getChannelData(0)
  const latencyMs = take.latency.measuredMs!
  const frames = pcmWav(await take.audio.arrayBuffer()).samples.length
  const timeZero = take.click.startFrame + Math.round((latencyMs / 1000) * take.sampleRate)
  return {
    type: opus.type,
    bytes: bytes.length,
    seconds: audio.duration,
    expectedSeconds: (take.audioStartFrame + frames - timeZero) / take.sampleRate,
    latencyMs,
    onsets: around.map((seconds) => onsetNear(samples, seconds, audio.sampleRate)),
    base64: btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")),
  }
}

/** Where the click's level first reaches 0.7 of its peak, half its power, which is when it sounds. */
const onsetNear = (samples: Float32Array, seconds: number, sampleRate: number): number => {
  const from = Math.max(0, Math.round((seconds - 0.1) * sampleRate))
  const window = samples.subarray(from, Math.round((seconds + 0.1) * sampleRate))
  const peak = window.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0)
  return (from + window.findIndex((sample) => Math.abs(sample) >= 0.7 * peak)) / sampleRate
}

/** Records until the run's beat `lastBeat` has sounded, the count-in's first being 0. */
const recordTake = async (bpm: number, lastBeat: number, around: ReadonlyArray<number>): Promise<Decoded> => {
  const clicks = steadyClicks(bpm, 4)
  const recorder = new TakeRecorder()
  await Effect.runPromise(
    clickTrack({ clicks, listen: true }).pipe(
      Stream.tap((event) =>
        event._tag === "Failed" ? Effect.die(event.reason) : Effect.sync(() => recorder.hear(event)),
      ),
      Stream.takeUntil((event) => event._tag === "Beat" && event.beat === lastBeat),
      Stream.runDrain,
    ),
  )
  return decode(recorder.finish(clicks)!, around)
}

/** A take at `sampleRate` with a click at each of `around` seconds after time zero, heard 137 ms late. */
const syntheticTake = async (sampleRate: number, around: ReadonlyArray<number>): Promise<Decoded> => {
  const startFrame = sampleRate
  const latencyFrames = Math.round(0.137 * sampleRate)
  const audioStartFrame = 1000
  // Just short of 4 s: the file's last samples then fall in its 200th packet, and the padding after them would
  // start a page of its own.
  const signal = noise(startFrame + latencyFrames + Math.round(3.99 * sampleRate) - audioStartFrame, 0.001, 5)
  for (const seconds of around)
    mixClick(signal, startFrame + latencyFrames - audioStartFrame + seconds * sampleRate, 0.5, sampleRate)
  const recorder = new TakeRecorder()
  recorder.hear({
    _tag: "Started",
    plan: { sampleRate, firstClick: 0, framesPerBeat: sampleRate / 4, countInBeats: 4, startFrame },
  })
  recorder.hear({ _tag: "MeasuredLatency", latencyMs: (latencyFrames / sampleRate) * 1000, clickLeak: 0 })
  recorder.hear({ _tag: "Captured", start: audioStartFrame, samples: signal })
  return decode(recorder.finish(steadyClicks(240, 4))!, around)
}

Object.assign(window, { recordTake, syntheticTake })

export interface OpusPage {
  readonly recordTake: typeof recordTake
  readonly syntheticTake: typeof syntheticTake
}
