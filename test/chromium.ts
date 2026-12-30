import { onTestFinished } from "bun:test"
import { chromium, type Browser } from "playwright-core"

export const CHROMIUM = process.env.CHROMIUM ?? "/usr/bin/chromium"

/**
 * Runs a test's browser work in a new Chromium, which does not outlive the test. It closes gracefully when the work
 * ends, so it removes its own temp files. A test that times out never gets there: bun skips the `finally`, never emits
 * the `exit` event that Playwright kills from, and its own SIGTERM does nothing to a stopped process. So
 * `onTestFinished` sends SIGKILL to the browser's process group, which needs `launchServer`: `launch` gives no kill.
 * The launch gives up, and kills the browser itself, before the tests' 120 s timeout.
 */
export async function withChromium(use: (browser: Browser) => Promise<void>): Promise<void> {
  const server = await chromium.launchServer({ executablePath: CHROMIUM, timeout: 30_000 })
  onTestFinished(() => server.kill())
  try {
    await use(await chromium.connect(server.wsEndpoint()))
  } finally {
    await server.close()
  }
}
