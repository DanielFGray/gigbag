import { expect, test } from "bun:test"
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { alphaTabAssets, alphaTabDistDir, collectAssets, rewriteWorkerUrls } from "./vite.ts"

const dist = alphaTabDistDir(import.meta.dir + "/..")

test("the dist folder holds the files the plugin emits next to the app", () => {
  for (const name of ["alphaTab.worker.mjs", "alphaTab.core.mjs", "alphaTab.worklet.mjs"]) {
    expect(existsSync(`${dist}/${name}`)).toBe(true)
  }
})

test("collectAssets lists the UMD script, the music font and the sound font", async () => {
  const assets = await collectAssets(dist)
  expect(assets.has("alphaTab.js")).toBe(true)
  expect(assets.has("font/Bravura.woff2")).toBe(true)
  expect(assets.has("soundfont/sonivox.sf2")).toBe(true)
})

test("rewriteWorkerUrls points the worker and the worklet at the hashed folder", async () => {
  const code = await Bun.file(`${dist}/alphaTab.mjs`).text()
  const out = rewriteWorkerUrls(code, "/alphatab/abc/")
  expect(out).toContain(`"/alphatab/abc/alphaTab.worker.mjs", "" + import.meta.url`)
  expect(out).toContain(`"/alphatab/abc/alphaTab.worklet.mjs", "" + import.meta.url`)
  expect(out).not.toContain(`"./alphaTab.worker.mjs"`)
})

test("rewriteWorkerUrls fails when alphaTab stops loading its worker by relative URL", () => {
  expect(() => rewriteWorkerUrls("export {}", "/x/")).toThrow(/alphaTab.worker.mjs/)
})

test("a client build emits the worker in the hashed folder and starts it from there", async () => {
  const { build } = await import("vite")
  const root = mkdtempSync(path.join(import.meta.dir, "..", ".vite-build-"))
  try {
    writeFileSync(path.join(root, "index.html"), `<script type="module" src="./main.js"></script>`)
    writeFileSync(
      path.join(root, "main.js"),
      `import { AlphaTabApi } from "@coderline/alphatab"\nconsole.log(AlphaTabApi)\n`,
    )
    await build({ root, logLevel: "silent", configFile: false, plugins: [alphaTabAssets()] })
    const out = path.join(root, "dist")
    const [hashed] = readdirSync(path.join(out, "alphatab")).filter((name) => /^[0-9a-f]{10}$/.test(name))
    expect(existsSync(path.join(out, "alphatab", hashed!, "alphaTab.worker.mjs"))).toBe(true)
    const chunks = readdirSync(path.join(out, "assets")).filter((name) => name.endsWith(".js"))
    const code = chunks.map((name) => readFileSync(path.join(out, "assets", name), "utf8")).join("\n")
    expect(code).toContain(`/alphatab/${hashed}/alphaTab.worker.mjs`)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}, 120_000)

type Middleware = (
  req: { url?: string },
  res: { setHeader: (name: string, value: string) => void; end: (body?: unknown) => void },
  next: (err?: unknown) => void,
) => void | Promise<void>

function setupDevMiddleware(base: string) {
  const plugin = alphaTabAssets()
  const configResolved = plugin.configResolved as (config: { command: string; base: string; root: string }) => void
  configResolved({ command: "serve", base, root: path.join(import.meta.dir, "..") })
  let middleware: Middleware | undefined
  const configureServer = plugin.configureServer as (server: { middlewares: { use: (fn: Middleware) => void } }) => void
  configureServer({
    middlewares: {
      use: (fn) => {
        middleware = fn
      },
    },
  })
  if (!middleware) throw new Error("configureServer did not register middleware")
  return async (url: string) => {
    const headers: Record<string, string> = {}
    let ended = false
    let body: unknown
    let passedNext = false
    await middleware!(
      { url },
      {
        setHeader: (name, value) => {
          headers[name] = value
        },
        end: (chunk) => {
          ended = true
          body = chunk
        },
      },
      (err) => {
        if (err) throw err
        passedNext = true
      },
    )
    return { headers, ended, body, passedNext }
  }
}

test("configureServer serves worklet and alphaTab assets under a non-root base path", async () => {
  for (const base of ["/studio/", "/studio"]) {
    const request = setupDevMiddleware(base)

    const worklet = await request("/studio/gigbag/capture-worklet.js?t=123")
    expect(worklet.ended).toBe(true)
    expect(worklet.passedNext).toBe(false)
    expect(worklet.headers["Content-Type"]).toContain("javascript")

    const alphaTab = await request("/studio/alphatab/alphaTab.js")
    expect(alphaTab.ended).toBe(true)
    expect(alphaTab.passedNext).toBe(false)
    expect(alphaTab.headers["Content-Type"]).toContain("javascript")

    expect((await request("/gigbag/capture-worklet.js")).passedNext).toBe(true)
    expect((await request("/alphatab/alphaTab.js")).passedNext).toBe(true)
  }
})

test("configureServer defaults to root base when base is empty", async () => {
  const request = setupDevMiddleware("")
  expect((await request("/gigbag/capture-worklet.js")).ended).toBe(true)
  expect((await request("/alphatab/alphaTab.js")).ended).toBe(true)
})
