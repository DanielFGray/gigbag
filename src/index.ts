export const ALPHATAB_PACKAGE = "@coderline/alphatab"

/** Where the Vite plugin serves alphaTab's fonts, sound font and UMD script, under the app's Vite `base`. */
export const ALPHATAB_BASE = "/alphatab/"

/**
 * The path the page asks for a file the Vite plugin serves: its root path under
 * the app's Vite `base`, which Vite writes into `import.meta.env`. It is `/`
 * where Vite did not build or serve this module.
 */
export const servedPath = (path: `/${string}`): string => `${import.meta.env?.BASE_URL ?? "/"}${path.slice(1)}`

/** `ALPHATAB_BASE` under the app's Vite `base`. */
export const alphaTabPath = (): string => servedPath(ALPHATAB_BASE)

export interface AlphaTabAssetUrls {
  readonly scriptFile: string
  readonly fontDirectory: string
  readonly soundFont: string
}

/**
 * The URLs to pass to alphaTab settings (`core.scriptFile`, `core.fontDirectory`,
 * `player.soundFont`), for files the `gigbag.js/vite` plugin serves.
 * `scriptFile` must be absolute: alphaTab loads it inside a worker started from
 * a blob URL, where a relative URL has no base to resolve against.
 * Call it in the browser only; it reads `document`.
 */
export function alphaTabAssetUrls(pageUrl: string = document.baseURI): AlphaTabAssetUrls {
  // `new URL`, not concatenation: a `base` can be a path from the root, a path from the page's folder (`./`), or a
  // full URL, which then stands without the page's.
  const directory = new URL(alphaTabPath(), pageUrl).href
  return {
    scriptFile: `${directory}alphaTab.js`,
    fontDirectory: `${directory}font/`,
    soundFont: `${directory}soundfont/sonivox.sf2`,
  }
}
