import { expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"
import { chromium } from "playwright-core"
import { exitOnSignal } from "../../scripts/exit-on-signal.ts"
import { alphaTabAssets } from "../vite.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/usr/bin/chromium"

type Middleware = (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void

/**
 * Transcribes a clean 440 Hz take at 48 kHz in Chromium, with the worker,
 * model and wasm files served by the kit's Vite plugin: its dev middleware is
 * mounted on a node:http server, which serves only the test's own page. The
 * unit tests cannot reach the worker boundary, the bundled TensorFlow wasm
 * backend, or the browser's model fetch. Vite's dev server itself does not
 * start under the test preload, which replaces setTimeout. It needs
 * /usr/bin/chromium, or CHROMIUM=<path>.
 */
test("the plugin's pitch worker transcribes a tone in Chromium", async () => {
  let middleware: Middleware | undefined
  const configure = alphaTabAssets().configureServer as (server: unknown) => unknown
  await configure({ middlewares: { use: (fn: Middleware) => (middleware = fn) } })
  const files = new Map<string, readonly [string, string | Buffer]>([
    ["/", ["text/html", '<!doctype html><script type="module" src="/page.js"></script>']],
    ["/tone.wav", ["audio/wav", toneWav()]],
  ])
  const server = createServer((request, response) =>
    middleware!(request, response, () => {
      const file = files.get(request.url ?? "")
      response.statusCode = file ? 200 : 404
      if (file) response.setHeader("content-type", file[0])
      response.end(file?.[1])
    }),
  )
  const root = mkdtempSync(path.join(tmpdir(), "gigbag-pitch-worker-"))
  const removeRoot = () => rmSync(root, { recursive: true, force: true })
  const releaseSignals = exitOnSignal(removeRoot)
  try {
    const entry = path.join(root, "entry.ts")
    writeFileSync(
      entry,
      `import { transcribeTake } from ${JSON.stringify(path.join(import.meta.dir, "take-pitch.ts"))}
;(globalThis as any).run = async () => {
  const bytes = new Uint8Array(await (await fetch("/tone.wav")).arrayBuffer())
  return transcribeTake({
    audio: new Blob([bytes], { type: "audio/wav" }),
    sampleRate: 48000,
    audioStartFrame: 0,
    click: { startFrame: 0 },
    latency: { measuredMs: 0 },
  })
}
`,
    )
    const pageBuild = await Bun.build({ entrypoints: [entry], target: "browser" })
    if (!pageBuild.success) throw new AggregateError(pageBuild.logs, "the pitch test page did not build")
    files.set("/page.js", ["text/javascript", await pageBuild.outputs[0]!.text()])
    await new Promise<void>((resolve) => server.listen(0, "localhost", resolve))
    const origin = `http://localhost:${(server.address() as AddressInfo).port}`
    const browser = await chromium.launch({ executablePath: CHROMIUM })
    try {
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
    }
  } finally {
    server.close()
    removeRoot()
    releaseSignals()
  }
}, 120_000)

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
