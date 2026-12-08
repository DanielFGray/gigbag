import { expect, test } from "bun:test"
import { pageTurnDelta } from "./follow-scroll.ts"

// A view whose top 100 px a sticky toolbar covers, 800 px tall; score lines 150 px tall.
const band = { top: 100, bottom: 800 }
const height = 150

test.each([
  ["stays while the line and the next one fit", 300, null],
  ["stays for a line whose next one just fits", 800 - 2 * height - 8, null],
  ["turns the page when the next line would be cut off", 600, 600 - 100 - 8],
  ["brings back a line that went under the toolbar", 40, 40 - 100 - 8],
  ["brings back a line below the view", 1200, 1200 - 100 - 8],
] as const)("%s", (_name, top, expected) => {
  expect(pageTurnDelta({ top, height }, band)).toBe(expected)
})
