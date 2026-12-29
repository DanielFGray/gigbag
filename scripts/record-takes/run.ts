/**
 * Serves the take recorder (page.tsx) and keeps it up until Ctrl-C. Run with `bun run record`, then open
 * http://localhost:4391 on this machine. To record on a phone, run `bun run record --tailnet`: browsers open the mic
 * only on HTTPS or localhost, so this also runs `tailscale serve`, which prints the HTTPS address for the tailnet and
 * takes it down on exit. `--scores <dir>` adds a folder of scores to the page's list, beside the kit's own test
 * exercises. Uploaded takes are written to ~/music/gigbag-takes, or GIGBAG_TAKES.
 */
import { homedir } from "node:os"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { serveOnTailnet } from "../tailnet-serve.ts"
import { serveRecorder } from "./server.ts"

const USAGE = `Usage: bun run record [--tailnet] [--scores <dir>]...

Serves the take recorder at http://localhost:${process.env.PORT ?? 4391}.

  --tailnet       Also serve it on the tailnet over HTTPS (needs tailscale).
  --scores <dir>  Also list the score files in <dir> (read with its subfolders). Repeatable.
  --help, -h      Show this text.`

const { values } = parseArgs({
  options: {
    tailnet: { type: "boolean", default: false },
    scores: { type: "string", multiple: true },
    help: { type: "boolean", short: "h", default: false },
  },
})
if (values.help) {
  console.log(USAGE)
  process.exit(0)
}

const PORT = Number(process.env.PORT ?? 4391)
const takesDir = process.env.GIGBAG_TAKES ?? join(homedir(), "music", "gigbag-takes")

const server = await serveRecorder({ port: PORT, takesDir, scoreDirs: values.scores ?? [] })
console.log(`Recorder at http://localhost:${server.port}; takes are written to ${takesDir}`)

if (values.tailnet) await serveOnTailnet(server)
