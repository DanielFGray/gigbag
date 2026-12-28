/**
 * Serves the notation editor playground (page.tsx) until Ctrl-C. Run with `bun run playground`, then open
 * http://localhost:4392. To try it on a phone, run `bun run playground --tailnet`, which prints the HTTPS address
 * for the tailnet.
 */
import { serveOnTailnet } from "../tailnet-serve.ts"
import { servePlayground } from "./server.ts"

const server = await servePlayground(Number(process.env.PORT ?? 4392))
console.log(`Playground at http://localhost:${server.port}`)
if (process.argv.includes("--tailnet")) await serveOnTailnet(server)
