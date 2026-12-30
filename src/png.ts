import { access } from "node:fs/promises"
import path from "node:path"
import { renderAsync } from "@resvg/resvg-js"
import { Effect } from "effect"
import { ScoreRenderError } from "./render.ts"
import type { StaticPart, StaticScore } from "./static.ts"

export interface PngOptions {
  /** alphaTab's `dist/font` folder, which holds Bravura.otf. */
  readonly fontDirectory: string
  /**
   * TrueType or OpenType files (.ttf, .otf, .ttc) for the titles, fret numbers
   * and other words. resvg skips any other file, a web font (.woff, .woff2)
   * included, without an error, and leaves the words out. No system fonts are
   * read, so a score draws the same on every machine. A family the score asks
   * for (Arial and Georgia by default) and these files lack is drawn in the
   * first of them; give bold and italic files to have those styles.
   */
  readonly textFonts: readonly [string, ...Array<string>]
  /** Width of the picture in pixels; its height follows. Defaults to the score's width. */
  readonly width?: number
}

/**
 * A drawn score as a PNG on white, for link previews and thumbnails, where a
 * browser loads no fonts for an SVG. Runs on a server: it reads font files
 * from disk and needs resvg's native module.
 */
export const renderScorePng = Effect.fnUntraced(function* (score: StaticScore, options: PngOptions) {
  const fontFiles = [...options.textFonts, path.join(options.fontDirectory, "Bravura.otf")]
  // resvg skips a font file it cannot read and then leaves its text out, without saying so.
  yield* Effect.forEach(fontFiles, (file) =>
    Effect.tryPromise({
      try: () => access(file),
      catch: (cause) => new ScoreRenderError({ message: `no font file at ${file}`, cause }),
    }),
  )
  const image = yield* Effect.tryPromise({
    try: () =>
      renderAsync(resvgSvg(score), {
        background: "white",
        fitTo: { mode: "width", value: options.width ?? score.width },
        font: { loadSystemFonts: false, fontFiles },
      }),
    catch: (cause) => new ScoreRenderError({ message: "resvg failed while drawing", cause }),
  })
  return new Uint8Array(image.asPng())
})

/** {@link renderScorePng} for callers outside Effect. */
export const renderScorePngPromise = (score: StaticScore, options: PngOptions): Promise<Uint8Array> =>
  Effect.runPromise(renderScorePng(score, options))

/**
 * The score as SVG that resvg draws as a browser would. resvg reads no
 * `@font-face`, so the music font goes by its own family name. It ignores the
 * CSS `white-space` too, so `xml:space` keeps the spaces alphaTab writes, as in
 * " = 90" after a tempo's note. See also {@link placed}.
 */
const resvgSvg = (score: StaticScore): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" xml:space="preserve" viewBox="0 0 ${score.width} ${score.height}" width="${score.width}" height="${score.height}" style="font-size:${score.musicFontSize}px"><style>.at{font-family:Bravura}</style>${score.parts.map(placed).join("")}</svg>`

/**
 * One band as a group. resvg clips a nested `<svg>` to its box whatever its
 * `overflow` says, and it ignores the CSS `font` shorthand alphaTab writes, so
 * the shorthand becomes the properties it stands for. User text cannot match:
 * alphaTab escapes its apostrophes.
 */
const placed = (part: StaticPart): string =>
  part.svg
    .replace(/^<svg [^>]*>/, `<g transform="translate(0 ${part.y})">`)
    .replace(/<\/svg>$/, "</g>")
    .replace(
      /style='stroke: none; font:((?:(?:bold|italic) )*)([\d.]+)px ([^;']+)/g,
      (_, styles: string, size: string, family: string) =>
        `style='stroke: none; font-size:${size}px; font-family:${family}; font-weight:${styles.includes("bold") ? "bold" : "normal"}; font-style:${styles.includes("italic") ? "italic" : "normal"}`,
    )
