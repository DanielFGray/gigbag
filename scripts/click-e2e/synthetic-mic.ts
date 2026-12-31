/**
 * Makes the page's microphone play an e2e take on the engine's own audio clock.
 *
 * Chromium's fake microphone plays its file on the wall clock. On a loaded
 * machine the file then slips 10-40 ms against the AudioContext mid-take, and a
 * millisecond check fails though the engine is right. Here `getUserMedia` gives
 * a live stream that the engine's AudioContext itself renders, so the take
 * cannot slip against the clicks. The engine still connects that stream to its
 * capture worklet as it would any other; only the device behind it is replaced.
 */
import type { Page } from "playwright-core"
import { CLICK_ONSET_SECONDS } from "../../src/click/click.ts"
import { SAMPLE_RATE } from "../../src/click/synth.ts"

const TAKE_PATH = "/synthetic-take.f32"
/** Where a take puts its first click: far enough in to hold the click's whole rise, since a cut one hits every band. */
export const FIRST_CLICK_SECONDS = 0.1
/** How long after the engine's first click the take's reaches the mic: the speaker-to-mic delay the session measures. */
const LATENCY_SECONDS = 0.3

/**
 * Every take the page then records hears `take`, whose click at
 * FIRST_CLICK_SECONDS reaches the mic LATENCY_SECONDS after the engine's first
 * click sounds. With `heldSeconds` the mic then repeats the take's last
 * `heldSeconds` until the page closes, so a page that runs late still hears them.
 * Call it before the page navigates.
 */
export async function installSyntheticMic(page: Page, take: Float32Array, heldSeconds = 0): Promise<void> {
  const body = Buffer.from(take.buffer, take.byteOffset, take.byteLength)
  await page.route(`**${TAKE_PATH}`, (route) => route.fulfill({ body }))
  await page.addInitScript(
    ({ path, takeDelaySeconds, sampleRate, heldSeconds }) => {
      const loaded = fetch(path)
        .then((response) => response.arrayBuffer())
        .then((bytes) => new Float32Array(bytes))
      let mic: { readonly node: MediaStreamAudioDestinationNode; readonly take: AudioBuffer } | undefined
      let context: AudioContext | undefined

      window.AudioContext = class extends AudioContext {
        constructor(options?: AudioContextOptions) {
          super(options)
          context = this
        }
      }
      navigator.mediaDevices.getUserMedia = async () => {
        const samples = await loaded
        const take = context!.createBuffer(1, samples.length, sampleRate)
        take.copyToChannel(samples, 0)
        mic = { node: context!.createMediaStreamDestination(), take }
        return mic.node.stream
      }

      // The first source the engine starts is its first click, so its start time places the take.
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
        start.call(this, when, ...rest)
        if (mic === undefined || this.context !== mic.node.context) return
        const { node, take } = mic
        mic = undefined
        const source = new AudioBufferSourceNode(node.context, { buffer: take })
        source.connect(node)
        if (heldSeconds > 0) {
          source.loop = true
          source.loopStart = take.duration - heldSeconds
          source.loopEnd = take.duration
        }
        // A slow page can reach here after the take was due: join it part-way, still in time with the clicks.
        const due = when + takeDelaySeconds
        const at = Math.max(due, node.context.currentTime + 0.05)
        start.call(source, at, at - due)
      }
    },
    {
      path: TAKE_PATH,
      // From the start of the click's waveform, which is when the engine starts its source, to the take's first frame.
      takeDelaySeconds: CLICK_ONSET_SECONDS + LATENCY_SECONDS - FIRST_CLICK_SECONDS,
      sampleRate: SAMPLE_RATE,
      heldSeconds,
    },
  )
}
