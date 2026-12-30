// Run as its own process by vite.test.ts: Vite's dev server needs Node's timers and fetch, which the test DOM replaces.
// Prints what the server answers for each URL the app asks for, under the base given as the first argument.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { createServer } from "vite"
import { alphaTabAssets } from "../src/vite.ts"

const repo = path.join(import.meta.dir, "..")
const root = mkdtempSync(path.join(repo, ".vite-dev-"))
writeFileSync(path.join(root, "package.json"), "{}")
const server = await createServer({
  root,
  base: process.argv[2]!,
  logLevel: "silent",
  configFile: false,
  plugins: [alphaTabAssets()],
  server: { port: 0 },
})
try {
  await server.listen()
  // Loaded through Vite, which is what gives the module the app's base.
  const { alphaTabAssetUrls } = (await server.ssrLoadModule(
    path.join(repo, "src/index.ts"),
  )) as typeof import("../src/index.ts")
  const urls = alphaTabAssetUrls(new URL(server.resolvedUrls!.local[0]!).origin)
  const served = await Promise.all(
    [urls.scriptFile, `${urls.fontDirectory}Bravura.woff2`, urls.soundFont].map(async (url) => {
      const response = await fetch(url)
      await response.arrayBuffer()
      return [new URL(url).pathname, response.headers.get("content-type")]
    }),
  )
  console.log(JSON.stringify(served))
} finally {
  await server.close()
  rmSync(root, { recursive: true, force: true })
}
