import { expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { createRequire } from "node:module"
import path from "node:path"
import { Resvg } from "@resvg/resvg-js"
import { Effect } from "effect"
import { renderScorePng, renderScorePngPromise, type PngOptions } from "./png.ts"
import { renderScoreSvgPromise } from "./render.ts"
import type { StaticScore } from "./static.ts"

const options: PngOptions = {
  fontDirectory: path.join(path.dirname(createRequire(import.meta.url).resolve("@coderline/alphatab")), "font"),
  textFonts: [execFileSync("fc-match", ["-f", "%{file}", "sans"], { encoding: "utf8" })],
}

/** The PNG's pixel size, and the box around everything that is not white. */
const read = (png: Uint8Array) => {
  const data = Buffer.from(png)
  const width = data.readUInt32BE(16)
  const height = data.readUInt32BE(20)
  const { pixels } = new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><image width="${width}" height="${height}" href="data:image/png;base64,${data.toString("base64")}"/></svg>`,
  ).render()
  const ink = (top: number, bottom: number) => {
    const xs: Array<number> = []
    const ys: Array<number> = []
    for (let y = top; y < bottom; y++)
      for (let x = 0; x < width; x++) {
        if (pixels[(y * width + x) * 4]! < 200) {
          xs.push(x)
          ys.push(y)
        }
      }
    return ys.length === 0
      ? { width: 0, height: 0 }
      : {
          width: xs.reduce((a, b) => Math.max(a, b)) - xs.reduce((a, b) => Math.min(a, b)) + 1,
          height: ys.at(-1)! - ys[0]! + 1,
        }
  }
  return { width, height, ink }
}

/** One band of a score holding `body`, in the markup alphaTab writes. */
const band = (body: string, height = 100): StaticScore => ({
  width: 200,
  height: 100,
  musicFontSize: 36,
  parts: [
    {
      y: 0,
      height,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="200px" height="${height}px" class="at-surface-svg">${body}</svg>`,
    },
  ],
})

const draw = async (score: StaticScore, extra?: Partial<PngOptions>) =>
  read(await renderScorePngPromise(score, { ...options, ...extra }))

test("text is drawn at the size alphaTab's font shorthand gives", async () => {
  const score = await renderScoreSvgPromise(
    { _tag: "AlphaTex", tex: `\\title "HHHH" . :4 0.6` },
    { width: 600, settings: { display: { resources: { titleFont: "10px serif" } } } },
  )
  const png = await draw(score)
  const title = png.ink(0, Math.floor(score.parts[1]!.y))
  expect(title.height).toBeGreaterThan(4)
  expect(title.height).toBeLessThan(12)
})

test("music symbols are drawn from Bravura", async () => {
  const png = await draw(
    band(`<g transform="translate(50 60)" class="at"><text style="stroke:none">&#57424;</text></g>`),
  )
  // A G clef is far taller than it is wide; a missing-glyph box or nothing is not.
  const clef = png.ink(0, png.height)
  expect(clef.height).toBeGreaterThan(clef.width * 2)
})

test("ink that leaves its band is not clipped", async () => {
  const png = await draw(band(`<rect x="10" y="0" width="10" height="80"/>`, 20))
  expect(png.ink(0, png.height).height).toBe(80)
})

test("width scales the picture and keeps its shape", async () => {
  const png = await draw(band(`<rect x="0" y="0" width="100" height="50"/>`), { width: 400 })
  expect([png.width, png.height]).toEqual([400, 200])
  expect(png.ink(0, png.height)).toEqual({ width: 200, height: 100 })
})

test("a font file that is not there fails instead of drawing nothing", async () => {
  const score = band("")
  for (const broken of [{ fontDirectory: "/no/such/font" }, { textFonts: ["/no/such/font.ttf"] as const }]) {
    const error = await Effect.runPromise(renderScorePng(score, { ...options, ...broken }).pipe(Effect.flip))
    expect(error._tag).toBe("ScoreRenderError")
  }
})

test("leading and repeated spaces keep their width", async () => {
  // The mark at the left edge makes the ink's width tell where the last letter ends.
  const end = async (text: string) => {
    const png = await draw(band(`<rect width="1" height="1"/><text y="60">${text}</text>`))
    return png.ink(0, png.height).width
  }
  const space = (await end("H H")) - (await end("HH"))
  // Three leading spaces and two more between the letters than "H H" has.
  expect((await end("   H   H")) - (await end("H H"))).toBeGreaterThan(space * 4)
})
