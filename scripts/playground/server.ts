/** The playground's server: the page (page.tsx) and alphaTab's files. It listens on this machine only. */
import { join } from "node:path"

const alphaTabDist = join(import.meta.dir, "../../node_modules/@coderline/alphatab/dist")
const javascript = { "content-type": "text/javascript" }
const PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Notation editor playground</title><div id="root"></div><script type="module" src="/page.js"></script>`

export async function servePlayground(port: number) {
  const built = await Bun.build({ entrypoints: [join(import.meta.dir, "page.tsx")], target: "browser" })
  if (!built.success) throw new AggregateError(built.logs, "the playground page did not build")
  const script = await built.outputs[0]!.text()

  return Bun.serve({
    port,
    hostname: "127.0.0.1",
    fetch: (request) => {
      const { pathname } = new URL(request.url)
      if (pathname.startsWith("/alphatab/"))
        return new Response(Bun.file(join(alphaTabDist, pathname.slice("/alphatab/".length))))
      // alphaTab's ESM build starts its worker from next to the page's script.
      if (/^\/alphaTab\.[a-z.]+\.mjs$/.test(pathname))
        return new Response(Bun.file(join(alphaTabDist, pathname.slice(1))), { headers: javascript })
      if (pathname === "/page.js") return new Response(script, { headers: javascript })
      return new Response(PAGE, { headers: { "content-type": "text/html" } })
    },
  })
}
