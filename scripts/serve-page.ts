/**
 * A test or playground page on this machine only, with the files the kit's Vite
 * plugin serves an app: alphaTab's, the capture worklet and the pitch worker.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import { join } from "node:path"
import { alphaTabAssets } from "../src/vite.ts"

type Middleware = (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void

const root = join(import.meta.dir, "..")
const dist = join(root, "node_modules/@coderline/alphatab/dist")

/** Builds the page's script from `entrypoint` and serves it on `port`; 0 picks a free one. */
export async function servePage(entrypoint: string, title: string, port: number) {
  const built = await Bun.build({ entrypoints: [entrypoint], target: "browser" })
  if (!built.success) throw new AggregateError(built.logs, `${entrypoint} did not build`)
  const script = await built.outputs[0]!.text()
  const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><div id="root"></div><script type="module" src="/page.js"></script>`

  let middleware: Middleware | undefined
  const plugin = alphaTabAssets()
  ;(plugin.configResolved as (config: object) => void)({ root, command: "serve", base: "/" })
  await (plugin.configureServer as (server: object) => unknown)({
    middlewares: { use: (fn: Middleware) => (middleware = fn) },
  })
  const server = createServer((request, response) =>
    middleware!(request, response, () => {
      const pathname = new URL(request.url ?? "/", "http://localhost").pathname
      const send = (type: string, body: string | Uint8Array) => {
        response.setHeader("content-type", type)
        response.end(body)
      }
      // alphaTab's ESM build starts its worker from next to the page's script.
      if (/^\/alphaTab\.[a-z.]+\.mjs$/.test(pathname))
        return void Bun.file(join(dist, pathname.slice(1)))
          .bytes()
          .then((bytes) => send("text/javascript", bytes))
      if (pathname === "/page.js") return send("text/javascript", script)
      send("text/html", page)
    }),
  )
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve))
  return {
    port: (server.address() as AddressInfo).port,
    stop: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}
