import { expect, test } from "bun:test"
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { PITCH_MODEL_PATH, PITCH_WASM_PATH, PITCH_WORKER_PATH } from "./charts/take-pitch.ts"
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

test("rewriteWorkerUrls replaces the URLs of the worker and the worklet", async () => {
  const code = await Bun.file(`${dist}/alphaTab.mjs`).text()
  const out = rewriteWorkerUrls(code, (name) => `URL_OF("${name}")`)
  expect(out).toContain(`URL_OF("alphaTab.worker.mjs"), "" + import.meta.url`)
  expect(out).toContain(`URL_OF("alphaTab.worklet.mjs"), "" + import.meta.url`)
  expect(out).not.toContain(`"./alphaTab.worker.mjs"`)
})

test("rewriteWorkerUrls fails when alphaTab stops loading its worker by relative URL", () => {
  expect(() => rewriteWorkerUrls("export {}", () => "x")).toThrow(/alphaTab.worker.mjs/)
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
    expect(existsSync(path.join(out, PITCH_WORKER_PATH.slice(1)))).toBe(true)
    expect(existsSync(path.join(out, PITCH_MODEL_PATH.slice(1)))).toBe(true)
    expect(existsSync(path.join(out, PITCH_WASM_PATH.slice(1), "tfjs-backend-wasm.wasm"))).toBe(true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}, 120_000)

test("with a base other than /, the dev server serves the URLs the app asks for", async () => {
  const script = path.join(import.meta.dir, "..", "test", "served-urls.ts")
  const child = Bun.spawn([process.execPath, script, "/sub/"], { stdout: "pipe", stderr: "inherit" })
  const out = await new Response(child.stdout).text()
  expect(await child.exited).toBe(0)
  expect(JSON.parse(out)).toEqual([
    ["/sub/alphatab/alphaTab.js", "text/javascript; charset=utf-8"],
    ["/sub/alphatab/font/Bravura.woff2", "font/woff2"],
    ["/sub/alphatab/soundfont/sonivox.sf2", "application/octet-stream"],
  ])
}, 30_000)

test("under a relative base, the built URLs of the worker and the worklet reach the emitted files", async () => {
  const { build } = await import("vite")
  const root = mkdtempSync(path.join(import.meta.dir, "..", ".vite-build-"))
  try {
    writeFileSync(path.join(root, "index.html"), `<script type="module" src="./main.js"></script>`)
    writeFileSync(
      path.join(root, "main.js"),
      `import { AlphaTabApi } from "@coderline/alphatab"\nconsole.log(AlphaTabApi)\n`,
    )
    await build({
      root,
      base: "./",
      logLevel: "silent",
      configFile: false,
      build: { minify: false },
      plugins: [alphaTabAssets()],
    })
    const assets = path.join(root, "dist", "assets")
    const urls = readdirSync(assets)
      .filter((name) => name.endsWith(".js"))
      .flatMap((name) => {
        const code = readFileSync(path.join(assets, name), "utf8")
        const loads = code.matchAll(/new URL\("([^"]*alphaTab\.work(?:er|let)\.mjs)", (?:"" \+ )?import\.meta\.url\)/g)
        return [...loads].map((load) => new URL(load[1]!, pathToFileURL(path.join(assets, name))))
      })
    const names = new Set(urls.map((url) => path.basename(url.pathname)))
    expect([...names].sort()).toEqual(["alphaTab.worker.mjs", "alphaTab.worklet.mjs"])
    expect(urls.filter((url) => !existsSync(url))).toEqual([])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}, 120_000)
