/**
 * Serves the take recorder (page.tsx) and keeps it up until Ctrl-C. Run with `bun run record`, then open
 * http://localhost:4391 on this machine. To record on a phone, run `bun run record --tailnet`: browsers open the mic
 * only on HTTPS or localhost, so this also runs `tailscale serve`, which prints the HTTPS address for the tailnet and
 * takes it down on exit. Uploaded takes are written to ~/music/gigbag-takes, or GIGBAG_TAKES.
 */
import { homedir } from "node:os"
import { join } from "node:path"
import { serveOnTailnet } from "../tailnet-serve.ts"
import { serveRecorder } from "./server.ts"

const PORT = Number(process.env.PORT ?? 4391)
const takesDir = process.env.GIGBAG_TAKES ?? join(homedir(), "music", "gigbag-takes")

const server = await serveRecorder({ port: PORT, takesDir })
console.log(`Recorder at http://localhost:${server.port}; takes are written to ${takesDir}`)

if (process.argv.includes("--tailnet")) await serveOnTailnet(server)
