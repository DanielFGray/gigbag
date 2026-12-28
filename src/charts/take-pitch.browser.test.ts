import { expect, test } from "bun:test"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import path from "node:path"
import { chromium } from "playwright-core"
import { PITCH_WASM_PATH, PITCH_WORKER_PATH } from "./take-pitch.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/usr/bin/chromium"

/**
 * Transcribes a clean 440 Hz take at 48 kHz through the real browser worker
 * (`src/charts/pitch-worker.ts` bundled as a module worker), with the model
 * and wasm files at the paths the Vite plugin serves. The unit tests cannot
 * reach the worker boundary, the bundled TensorFlow wasm backend, or the
 * browser's model fetch.
 */
test.skipIf(!existsSync(CHROMIUM))(
  "the pitch worker transcribes a tone in Chromium",
  async () => {
    const require = createRequire(import.meta.url)
    const packageDir = (name: string) => path.join(require.resolve(`${name}/package.json`), "..")
    const modelDir = path.join(packageDir("@spotify/basic-pitch"), "model")
    const wasmDir = path.join(packageDir("@tensorflow/tfjs-backend-wasm"), "dist")

    const root = mkdtempSync(path.join(tmpdir(), "gigbag-pitch-worker-"))
    const server = createServer((request, response) => {
      const { pathname } = new URL(request.url ?? "/", "http://localhost")
      if (pathname === PITCH_WORKER_PATH) {
        response.setHeader("content-type", "text/javascript")
        response.end(readFileSync(path.join(root, "worker.js")))
      } else if (pathname.startsWith("/gigbag/pitch/model/")) {
        response.setHeader("content-type", pathname.endsWith(".json") ? "application/json" : "application/octet-stream")
        response.end(readFileSync(path.join(modelDir, pathname.slice("/gigbag/pitch/model/".length))))
      } else if (pathname.startsWith(PITCH_WASM_PATH)) {
        response.setHeader("content-type", "application/wasm")
        response.end(readFileSync(path.join(wasmDir, pathname.slice(PITCH_WASM_PATH.length))))
      } else if (pathname === "/tone.wav") {
        response.setHeader("content-type", "audio/wav")
        response.end(toneWav())
      } else if (pathname === "/page.js") {
        response.setHeader("content-type", "text/javascript")
        response.end(readFileSync(path.join(root, "page.js")))
      } else {
        response.setHeader("content-type", "text/html")
        response.end('<!doctype html><script type="module" src="/page.js"></script>')
      }
    })
    const browser = await chromium.launch({ executablePath: CHROMIUM })
    try {
      const worker = await Bun.build({
        entrypoints: [path.join(import.meta.dir, "pitch-worker.ts")],
        target: "browser",
        minify: true,
      })
      if (!worker.success) throw new AggregateError(worker.logs, "the pitch worker did not build")
      writeFileSync(path.join(root, "worker.js"), await worker.outputs[0]!.text())
      const entry = path.join(root, "entry.ts")
      writeFileSync(
        entry,
        `import { transcribeTake } from ${JSON.stringify(path.join(import.meta.dir, "take-pitch.ts"))}
(globalThis as any).run = async () => {
  const bytes = new Uint8Array(await (await fetch("/tone.wav")).arrayBuffer())
  const take = {
    audio: new Blob([bytes], { type: "audio/wav" }),
    sampleRate: 48000,
    audioStartFrame: 0,
    click: { startFrame: 0 },
    latency: { measuredMs: 0 },
  }
  return transcribeTake(take)
}
`,
      )
      const pageBuild = await Bun.build({ entrypoints: [entry], target: "browser" })
      if (!pageBuild.success) throw new AggregateError(pageBuild.logs, "the pitch test page did not build")
      writeFileSync(path.join(root, "page.js"), await pageBuild.outputs[0]!.text())
      await new Promise<void>((resolve) => server.listen(0, "localhost", resolve))
      const origin = `http://localhost:${(server.address() as AddressInfo).port}`

      const page = await browser.newPage()
      const errors: Array<string> = []
      page.on("pageerror", (error) => errors.push(error.message))
      await page.goto(origin)
      const notes = await page.evaluate(() => (globalThis as unknown as { run: () => Promise<unknown> }).run())
      expect(errors).toEqual([])
      const heard = notes as Array<{ atMs: number; durationMs: number; pitch: number; contourCents: number[] }>
      expect(heard.length).toBeGreaterThan(0)
      const a4 = heard.find((note) => note.pitch === 69)
      expect(a4).toBeDefined()
      expect(Math.abs(a4!.atMs)).toBeLessThan(200)
      expect(a4!.durationMs).toBeGreaterThan(800)
      const median = [...a4!.contourCents].sort((a, b) => a - b)[a4!.contourCents.length >> 1]!
      expect(Math.abs(median)).toBeLessThan(20)
    } finally {
      await browser.close()
      server.close()
      rmSync(root, { recursive: true, force: true })
    }
  },
  120_000,
)

/** A 1.2 s 440 Hz mono 16-bit WAV at 48 kHz: the worker must resample it to the model's 22.05 kHz. */
function toneWav(): Buffer {
  const sampleRate = 48000
  const samples = Math.round(1.2 * sampleRate)
  const out = Buffer.alloc(44 + samples * 2)
  out.write("RIFF", 0)
  out.writeUInt32LE(36 + samples * 2, 4)
  out.write("WAVEfmt ", 8)
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(1, 22)
  out.writeUInt32LE(sampleRate, 24)
  out.writeUInt32LE(sampleRate * 2, 28)
  out.writeUInt16LE(2, 32)
  out.writeUInt16LE(16, 34)
  out.write("data", 36)
  out.writeUInt32LE(samples * 2, 40)
  for (let i = 0; i < samples; i++) {
    out.writeInt16LE(Math.round(0.3 * Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 32767), 44 + i * 2)
  }
  return out
}
