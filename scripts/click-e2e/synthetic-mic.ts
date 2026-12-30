/**
 * Feeds an e2e take into the engine's own AudioContext as a buffer source, in
 * place of the audio Chromium's fake microphone plays from a file.
 *
 * Chromium's `--use-file-for-fake-audio-capture` source feeds its file on the
 * wall clock, so on a loaded machine it slips against the AudioContext clock:
 * the file steps 10-40 ms mid-take, which the session correctly reports as a
 * timing change and fails the e2e's millisecond check though the engine is
 * right. A buffer source scheduled on the same context as the capture worklet
 * cannot slip against it. The page still opens Chromium's fake input by its
 * deviceId; only the audio it carries is this take.
 */
import type { Page } from "playwright-core"
import { CLICK_ONSET_SECONDS } from "../../src/click/click.ts"
import { SAMPLE_RATE } from "../../src/click/synth.ts"

/** Path the test server serves the take's raw float samples at. */
export const SYNTHETIC_TAKE_PATH = "/gigbag-synthetic-take.f32"

/** The response body for `SYNTHETIC_TAKE_PATH`: the samples' bytes, as the page fetches them. */
export const takeBytes = (samples: Float32Array): ArrayBuffer => samples.slice().buffer

/** How long after each scheduled click the take's click reaches the mic; the session measures it. */
const LATENCY_SECONDS = 0.3
/**
 * Silence before the take's first click: it keeps that click whole (a click
 * at frame 0 loses its rise), and starts the source on a beat boundary.
 */
const LEAD_SECONDS = 0.3
/** A source starts at least this far ahead, so its start lands in the future on the context clock. */
const MIN_AHEAD_SECONDS = 0.02

interface SyntheticMic {
  readonly context: AudioContext
  readonly placeholder: GainNode
  samples: Float32Array | null
  started: boolean
}

/**
 * Loads the take and overrides the page's AudioContext to feed it as the
 * microphone. Call before navigating; `syntheticTakeReady` waits for the take
 * after each navigation.
 */
export async function installSyntheticMic(page: Page, beatSeconds: number): Promise<void> {
  await page.addInitScript(
    ({ path, beatSeconds, onsetSeconds, latencySeconds, leadSeconds, minAheadSeconds, sampleRate }) => {
      const loaded = fetch(path)
        .then((response) => response.arrayBuffer())
        .then((bytes) => new Float32Array(bytes))
      ;(window as unknown as { syntheticTakeReady: Promise<void> }).syntheticTakeReady = loaded.then(() => undefined)

      const NativeAudioContext = window.AudioContext
      const nativeStart = Object.getOwnPropertyDescriptor(AudioBufferSourceNode.prototype, "start")!.value as (
        this: AudioBufferSourceNode,
        when?: number,
        offset?: number,
        duration?: number,
      ) => void
      const syntheticSources = new WeakSet<AudioBufferSourceNode>()
      const sourceStates = new WeakMap<AudioBufferSourceNode, SyntheticMic>()

      // The engine creates its click sources on the context; the first click
      // source tells us when beat 0 sounds, so the take's clicks stay in phase.
      AudioBufferSourceNode.prototype.start = function (
        this: AudioBufferSourceNode,
        when = 0,
        offset?: number,
        duration?: number,
      ) {
        const state = sourceStates.get(this)
        if (syntheticSources.has(this) || state === undefined) {
          nativeStart.call(this, when, offset, duration)
          return
        }
        if (!state.started && state.samples !== null) {
          state.started = true
          const { context, placeholder, samples } = state
          const source = context.createBufferSource()
          syntheticSources.add(source)
          const leadFrames = Math.round(leadSeconds * sampleRate)
          const buffer = context.createBuffer(1, samples.length + leadFrames, sampleRate)
          buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0, leadFrames)
          source.buffer = buffer
          source.connect(placeholder)
          const now = context.currentTime
          const target = when + onsetSeconds + latencySeconds - leadSeconds
          const ahead = (((target - now) % beatSeconds) + beatSeconds) % beatSeconds
          source.start(now + (ahead < minAheadSeconds ? ahead + beatSeconds : ahead))
        }
        nativeStart.call(this, when, offset, duration)
      }

      class SyntheticAudioContext extends NativeAudioContext {
        constructor(options?: AudioContextOptions) {
          super(options)
          const state: SyntheticMic = {
            context: this,
            placeholder: this.createGain(),
            samples: null,
            started: false,
          }
          void loaded.then((samples) => {
            state.samples = samples
          })
          // The engine calls createMediaStreamSource(stream).connect(capture);
          // the placeholder is where the take's buffer source connects later.
          this.createMediaStreamSource = () => state.placeholder as unknown as MediaStreamAudioSourceNode
          const createBufferSource = this.createBufferSource.bind(this)
          this.createBufferSource = () => {
            const source = createBufferSource()
            sourceStates.set(source, state)
            return source
          }
        }
      }
      window.AudioContext = SyntheticAudioContext as unknown as typeof AudioContext
    },
    {
      path: SYNTHETIC_TAKE_PATH,
      beatSeconds,
      onsetSeconds: CLICK_ONSET_SECONDS,
      latencySeconds: LATENCY_SECONDS,
      leadSeconds: LEAD_SECONDS,
      minAheadSeconds: MIN_AHEAD_SECONDS,
      sampleRate: SAMPLE_RATE,
    },
  )
}

/** Resolves once the page has fetched the synthetic take; await after each navigation before listening. */
export const syntheticTakeReady = (page: Page): Promise<void> =>
  page.evaluate(() => (window as unknown as { syntheticTakeReady: Promise<void> }).syntheticTakeReady)
