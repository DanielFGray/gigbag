/**
 * The recorder's server: the page (page.tsx), alphaTab's files, the click's worklet, and `POST /takes`, which
 * writes an uploaded take's files into `takesDir`. It listens on this machine only: a phone reaches it through a
 * proxy that adds HTTPS (run.ts).
 */
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Effect } from "effect"
import { CAPTURE_WORKLET_PATH, captureWorkletSource } from "../../src/click/capture-worklet.ts"
import { readTakeUpload } from "../../src/click/take-upload.ts"
import { listScores } from "./scores.ts"

const alphaTabDist = join(import.meta.dir, "../../node_modules/@coderline/alphatab/dist")
const javascript = { "content-type": "text/javascript" }
const PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Record a take</title><div id="root"></div><script type="module" src="/page.js"></script>`

export async function serveRecorder({
  port,
  takesDir,
  scoreDirs = [],
}: {
  port: number
  takesDir: string
  /** Extra score folders to list after the kit's own test exercises. */
  scoreDirs?: ReadonlyArray<string>
}) {
  const built = await Bun.build({ entrypoints: [join(import.meta.dir, "page.tsx")], target: "browser" })
  if (!built.success) throw new AggregateError(built.logs, "the recorder page did not build")
  const script = await built.outputs[0]!.text()
  const sources = await listScores(scoreDirs)
  const scores = sources.map((source) => source.entry)
  const sourcesById = new Map(sources.map((source) => [source.entry.id, source]))

  return Bun.serve({
    port,
    hostname: "127.0.0.1",
    fetch: (request) => {
      const { pathname } = new URL(request.url)
      if (pathname === "/takes" && request.method === "POST") return save(request, takesDir)
      if (pathname === "/scores") return Response.json(scores)
      const listed = /^\/scores\/([^/]+)$/.exec(pathname)
      if (listed !== null) {
        const source = sourcesById.get(listed[1] ?? "")
        return source === undefined
          ? new Response("No such score.", { status: 404 })
          : new Response(Bun.file(source.path))
      }
      // The worklet is a file the Vite plugin serves in an app; the recorder serves the same text.
      if (pathname === CAPTURE_WORKLET_PATH) return new Response(captureWorkletSource(), { headers: javascript })
      if (pathname.startsWith("/alphatab/"))
        return new Response(Bun.file(join(alphaTabDist, pathname.slice("/alphatab/".length))))
      // alphaTab's ESM build starts its worker and worklet from next to the page's script.
      if (/^\/alphaTab\.[a-z.]+\.mjs$/.test(pathname))
        return new Response(Bun.file(join(alphaTabDist, pathname.slice(1))), { headers: javascript })
      if (pathname === "/page.js") return new Response(script, { headers: javascript })
      return new Response(PAGE, { headers: { "content-type": "text/html" } })
    },
  })
}

/** Writes an uploaded take. One sent again, after its answer was lost, writes the same files again. */
async function save(request: Request, takesDir: string): Promise<Response> {
  // Another site open in the same browser could post a form here; the browser says where a request comes from.
  if ((request.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin")
    return new Response("Takes are accepted from the recorder page only.", { status: 403 })
  return Effect.runPromise(
    readTakeUpload(request).pipe(
      Effect.flatMap((files) =>
        Effect.tryPromise(async () => {
          await mkdir(takesDir, { recursive: true })
          for (const file of files) await writeFile(join(takesDir, file.name), file.content.stream())
        }),
      ),
      Effect.match({
        onSuccess: () => new Response(null, { status: 201 }),
        onFailure: (error) => {
          console.error(error)
          return error._tag === "TakeUploadError"
            ? new Response(error.message, { status: 400 })
            : new Response("The computer could not write the take. Its terminal says why.", { status: 500 })
        },
      }),
    ),
  )
}
