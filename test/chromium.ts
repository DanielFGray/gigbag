import { onTestFinished } from "bun:test"
import { chromium, type Browser } from "playwright-core"

export const CHROMIUM = process.env.CHROMIUM ?? "/usr/bin/chromium"

/**
 * Chromium for the calling test, killed when that test ends, even when it ends by timeout. A timeout skips the test's
 * `finally`, `bun test` never emits the `exit` event that Playwright kills from, and bun's own SIGTERM does nothing to
 * a stopped process. `launchServer` is used for its `kill`, which sends SIGKILL to the whole browser process group.
 * The launch gives up, and kills the browser itself, before the tests' 120 s timeout.
 */
export async function launchChromium(): Promise<Browser> {
  const server = await chromium.launchServer({ executablePath: CHROMIUM, timeout: 30_000 })
  onTestFinished(() => server.kill())
  return chromium.connect(server.wsEndpoint())
}
