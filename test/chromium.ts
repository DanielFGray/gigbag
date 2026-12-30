import { onTestFinished } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { chromium, type Browser, type BrowserServer } from "playwright-core"

export const CHROMIUM = process.env.CHROMIUM ?? "/usr/bin/chromium"

/**
 * Chromium for the calling test, killed when that test ends, even when it ends by timeout. A timeout skips the test's
 * `finally`, `bun test` never emits the `exit` event that Playwright kills from, and bun's own SIGTERM does nothing to
 * a stopped process. `launchServer` is used for its `kill`, which sends SIGKILL to the whole browser process group.
 * A killed Chromium cannot remove its own temp files, so it gets a temp directory that is removed after it. The launch
 * gives up, and kills the browser itself, before the tests' 120 s timeout.
 */
export async function launchChromium(): Promise<Browser> {
  const temp = mkdtempSync(path.join(tmpdir(), "gigbag-chromium-"))
  let server: BrowserServer | undefined
  onTestFinished(async () => {
    await server?.kill()
    rmSync(temp, { recursive: true, force: true })
  })
  server = await chromium.launchServer({
    executablePath: CHROMIUM,
    env: { ...process.env, TMPDIR: temp },
    timeout: 30_000,
  })
  return chromium.connect(server.wsEndpoint())
}
