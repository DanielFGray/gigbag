/** The playground's server: the page (page.tsx) and the kit's files. It listens on this machine only. */
import { join } from "node:path"
import { servePage } from "../serve-page.ts"

export const servePlayground = (port: number) =>
  servePage(join(import.meta.dir, "page.tsx"), "Notation editor playground", port)
