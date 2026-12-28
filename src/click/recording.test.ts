import { expect, test } from "bun:test"
import { steadyClicks } from "./clicks.ts"
import { TakeRecorder } from "./recording.ts"

test("a recorded take keeps each sample at its frame, a dropout as silence, and lists the clicks that sounded", async () => {
  const recorder = new TakeRecorder()
  // 120 BPM at 48 kHz: a click every 24000 frames.
  const plan = { sampleRate: 48_000, firstClick: 1000, framesPerBeat: 24_000, countInBeats: 4, startFrame: 97_000 }
  recorder.hear({ _tag: "Started", plan })
  const block = new Float32Array([0.5, -1])
  recorder.hear({ _tag: "Captured", start: 500, samples: block })
  // The engine shares the block with its analysis, which may write over it.
  block.fill(0)
  recorder.hear({ _tag: "Captured", start: 504, samples: new Float32Array([1, 2]) })
  recorder.hear({ _tag: "Beat", beat: 2 })

  const take = recorder.finish(steadyClicks(120, 4))!
  expect(take.click.clickFrames).toEqual([1000, 25_000, 49_000])
  expect(take.audioStartFrame).toBe(500)
  const wav = new DataView(await take.audio.arrayBuffer())
  expect(wav.getUint32(24, true)).toBe(48_000)
  // 16-bit samples after the 44-byte header: the two blocks, the gap between them, and clipping at full scale.
  expect(Array.from({ length: (wav.byteLength - 44) / 2 }, (_, i) => wav.getInt16(44 + i * 2, true))).toEqual([
    16384, -32767, 0, 0, 32767, 32767,
  ])
})

test("a run that heard no audio has no recorded take", () => {
  expect(new TakeRecorder().finish(steadyClicks(120, 4))).toBeNull()
})
