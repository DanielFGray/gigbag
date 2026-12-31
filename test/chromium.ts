import { onTestFinished } from "bun:test"
import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { chromium, type Browser } from "playwright-core"

export const CHROMIUM = process.env.CHROMIUM ?? "/usr/bin/chromium"

/**
 * Runs a test's browser work in a new Chromium, which does not outlive the test. It closes gracefully when the work
 * ends, so it removes its own temp files. A test that times out never gets there: bun skips the `finally`, never emits
 * the `exit` event that Playwright kills from, and its own SIGTERM does nothing to a stopped process. So
 * `onTestFinished` sends SIGKILL to the browser's process group. It finds the browser by a command-line marker, because
 * Playwright hands out no process before a launch completes, and a browser can freeze before that.
 */
export async function withChromium(use: (browser: Browser) => Promise<void>): Promise<void> {
  const marker = `--gigbag-test=${randomUUID()}`
  const launch = chromium.launch({ executablePath: CHROMIUM, args: [marker] })
  onTestFinished(async () => {
    killProcessGroups(marker)
    // Playwright removes its temp folders once it sees the browser gone; bun may end the run unless this waits
    await launch.then(
      (browser) => browser.close(),
      () => {},
    )
  })
  const browser = await launch
  try {
    await use(browser)
  } finally {
    await browser.close()
  }
}

/** SIGKILL to the group of every process with `marker` in its command line that leads one, as Playwright's browser does. */
function killProcessGroups(marker: string): void {
  const found = spawnSync("pgrep", ["-f", "--", marker], { encoding: "utf8" })
  if (found.error) throw found.error
  for (const pid of found.stdout.split("\n").filter(Boolean)) {
    try {
      process.kill(-Number(pid), "SIGKILL")
    } catch (error) {
      // ESRCH: it leads no group, or it has already gone
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error
    }
  }
}
