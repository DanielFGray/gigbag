/**
 * Plays a score through `useScorePlayer` in Chromium and checks that a position event renders only the seek bar,
 * and that a click on the score focuses it so keys reach the player.
 * alphaTab fires `playerPositionChanged` about every 10 ms while it plays; if the hook's state changed with each
 * one, the component that calls the hook and everything under it would render about 100 times a second.
 * happy-dom cannot reach this path: alphaTab builds no API outside a browser, and only real playback fires the events.
 * Run with `bun run e2e:player`; it needs /usr/bin/chromium, or CHROMIUM=<path>.
 */
import { join } from "node:path"
import { chromium, type Page } from "playwright-core"
import { exitOnSignal } from "../exit-on-signal.ts"

const PLAY_MS = 5000
/** The host may render for a discrete change (playing, sound ready); a position event must not render it. */
const MAX_HOST_RENDERS_PER_SECOND = 2
/** The seek bar's value must follow the playhead: over the span it moves at least this share of the time played. */
const MIN_SEEK_SHARE = 0.8

const dist = join(import.meta.dir, "../../node_modules/@coderline/alphatab/dist")
const failures: Array<string> = []
const built = await Bun.build({ entrypoints: [join(import.meta.dir, "page.tsx")], target: "browser" })
if (!built.success) throw new AggregateError(built.logs, "the test page did not build")
const script = await built.outputs[0]!.text()
const server = Bun.serve({
  port: 0,
  fetch: (request) => {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith("/alphatab/"))
      return new Response(Bun.file(join(dist, pathname.slice("/alphatab/".length))))
    // The ESM build starts its worker and worklet from next to the page's script.
    if (/^\/alphaTab\.[a-z.]+\.mjs$/.test(pathname))
      return new Response(Bun.file(join(dist, pathname.slice(1))), { headers: { "content-type": "text/javascript" } })
    return pathname === "/page.js"
      ? new Response(script, { headers: { "content-type": "text/javascript" } })
      : new Response(`<!doctype html><div id="root"></div><script type="module" src="/page.js"></script>`, {
          headers: { "content-type": "text/html" },
        })
  },
})
exitOnSignal()
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
  args: ["--autoplay-policy=no-user-gesture-required"],
})
try {
  const page = await browser.newPage()
  page.on("pageerror", (error) => failures.push(`page error: ${error.message}`))
  await page.goto(`http://localhost:${server.port}`)
  await statusReaches(page, "ready")
  await page.click("[data-test=play]")
  await statusReaches(page, "playing")
  const before = await sample(page)
  await page.waitForTimeout(PLAY_MS)
  const after = await sample(page)

  const perSecond = (count: number) => (count * 1000) / PLAY_MS
  const events = perSecond(after.positionEvents - before.positionEvents)
  const renders = perSecond(after.hostRenders - before.hostRenders)
  const seekMoved = after.seekMs - before.seekMs
  console.log(
    `per second of playback: ${events.toFixed(1)} position events, ${renders.toFixed(1)} host renders; the seek bar moved ${seekMoved} ms in ${PLAY_MS} ms`,
  )
  if (events < 10) failures.push(`only ${events.toFixed(1)} position events a second: the measure is too weak`)
  if (renders > MAX_HOST_RENDERS_PER_SECOND)
    failures.push(`the host rendered ${renders.toFixed(1)} times a second; position events must not render it`)
  if (seekMoved < PLAY_MS * MIN_SEEK_SHARE)
    failures.push(`the seek bar moved ${seekMoved} ms in ${PLAY_MS} ms of playback`)
  await clickFocusesScore(page)
} finally {
  await browser.close()
  void server.stop()
}
if (failures.length > 0) {
  for (const failure of failures) console.error(`FAIL ${failure}`)
  process.exit(1)
}
console.log("ok")

/**
 * A click on the drawn score must focus it, so keys reach the player: alphaTab's surface prevents the
 * default on the mouse press, so the browser never moves focus to the host. Focus the play button by
 * clicking it first, then click the score and press Space, which pauses when the player has the key.
 */
async function clickFocusesScore(page: Page) {
  await page.click("[data-test=play]")
  await page.click("[data-test=score]")
  const focused = await page.evaluate(() => document.activeElement === document.querySelector("[data-test=score]"))
  if (!focused)
    failures.push(
      `after a click on the score, focus stayed on ${await page.evaluate(
        () => (document.activeElement as HTMLElement)?.dataset?.test ?? document.activeElement?.tagName,
      )}`,
    )
  await page.keyboard.press("Space")
  await statusReaches(page, "stopped")
}

async function statusReaches(page: Page, word: string) {
  await page
    .waitForFunction(
      (word) => document.querySelector("[data-test=status]")?.textContent?.split(" ").includes(word),
      word,
      {
        timeout: 15_000,
      },
    )
    .catch(async () => {
      throw new Error(`the player never reached "${word}": ${await page.textContent("[data-test=status]")}`)
    })
}

function sample(page: Page) {
  return page.evaluate(() => {
    const { counts } = window as unknown as { counts: { hostRenders: number; positionEvents: number } }
    const range = document.querySelector<HTMLInputElement>("input[type=range]")
    return { ...counts, seekMs: Number(range?.value ?? 0) }
  })
}
