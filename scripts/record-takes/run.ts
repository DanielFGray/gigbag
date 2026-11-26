/**
 * Serves the take recorder (page.tsx) at http://localhost:4391 and keeps it up until Ctrl-C. Open it in a browser
 * on this machine: browsers open the mic only on localhost or HTTPS. Run with `bun run record`.
 */
import { join } from "node:path"
import { CAPTURE_WORKLET_PATH, captureWorkletSource } from "../../src/click/capture-worklet.ts"

const PORT = Number(process.env.PORT ?? 4391)
const alphaTabDist = join(import.meta.dir, "../../node_modules/@coderline/alphatab/dist")

const built = await Bun.build({ entrypoints: [join(import.meta.dir, "page.tsx")], target: "browser" })
if (!built.success) throw new AggregateError(built.logs, "the recorder page did not build")
const script = await built.outputs[0]!.text()
const javascript = { "content-type": "text/javascript" }

const server = Bun.serve({
  port: PORT,
  fetch: (request) => {
    const { pathname } = new URL(request.url)
    // The worklet is a file the Vite plugin serves in an app; the recorder serves the same text.
    if (pathname === CAPTURE_WORKLET_PATH) return new Response(captureWorkletSource(), { headers: javascript })
    if (pathname.startsWith("/alphatab/"))
      return new Response(Bun.file(join(alphaTabDist, pathname.slice("/alphatab/".length))))
    // alphaTab's ESM build starts its worker and worklet from next to the page's script.
    if (/^\/alphaTab\.[a-z.]+\.mjs$/.test(pathname))
      return new Response(Bun.file(join(alphaTabDist, pathname.slice(1))), { headers: javascript })
    if (pathname === "/page.js") return new Response(script, { headers: javascript })
    return new Response(
      `<!doctype html><meta charset="utf-8"><title>Record a take</title><div id="root"></div><script type="module" src="/page.js"></script>`,
      {
        headers: { "content-type": "text/html" },
      },
    )
  },
})
console.log(`Recorder at http://localhost:${server.port}`)
