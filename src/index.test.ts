import { expect, test } from "bun:test"
import { alphaTabAssetUrls } from "./index.ts"

test("under a relative Vite base, the alphaTab URLs are in the page's own folder", () => {
  const base = process.env.BASE_URL
  const page = location.href
  // The test DOM's page is about:blank, which no path resolves against.
  const { happyDOM } = window as unknown as { happyDOM: { setURL: (url: string) => void } }
  happyDOM.setURL("https://example.com/sub/index.html")
  process.env.BASE_URL = "./"
  try {
    expect(alphaTabAssetUrls()).toEqual({
      scriptFile: "https://example.com/sub/alphatab/alphaTab.js",
      fontDirectory: "https://example.com/sub/alphatab/font/",
      soundFont: "https://example.com/sub/alphatab/soundfont/sonivox.sf2",
    })
  } finally {
    happyDOM.setURL(page)
    if (base === undefined) delete process.env.BASE_URL
    else process.env.BASE_URL = base
  }
})
