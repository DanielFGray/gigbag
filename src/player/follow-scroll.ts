import type { IScrollHandler, rendering } from "@coderline/alphatab"

/**
 * Follow-scroll that turns pages instead of moving on every line. While the score plays, the view stays still as
 * long as the playing line and room for the next one are in view. When the line runs low, or out of view, the view
 * scrolls so that the line sits just below `cover()`: the element that covers the top of the view, such as the
 * app's sticky toolbar. It is measured at each scroll, because its height can change (a toolbar that wraps on a
 * phone, a header that hides itself). With no cover, the line goes to the top of the view.
 *
 * `host` is the element alphaTab draws into; `scroller()` gives the element that scrolls it, or `null` for the window.
 */
export function pageTurnScrollHandler(
  host: HTMLElement,
  scroller: () => HTMLElement | null,
  cover: () => HTMLElement | null,
): IScrollHandler {
  let lastLine: object | null = null
  const follow = (beat: rendering.BeatBounds, force: boolean) => {
    const system = beat.barBounds.masterBarBounds.staffSystemBounds
    if (!system || (!force && system === lastLine)) return
    lastLine = system
    const hostTop = host.getBoundingClientRect().top
    const line = { top: hostTop + system.realBounds.y, height: system.realBounds.h }
    const element = scroller()
    const delta = pageTurnDelta(line, visibleBand(element, cover()))
    if (delta === null) return
    const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
    ;(element ?? window).scrollBy({ top: delta, behavior })
  }
  return {
    forceScrollTo: (beat) => follow(beat, true),
    onBeatCursorUpdating: (beat) => follow(beat, false),
    [Symbol.dispose]: () => {},
  }
}

/** Space left between the cover and the line it scrolls to, in CSS pixels. */
const LINE_GAP = 8

/** A vertical span in viewport coordinates. */
export interface Band {
  readonly top: number
  readonly bottom: number
}

/**
 * How far to scroll so the playing line sits just below the top of the band, or null to stay. The line stays while
 * it starts inside the band and the band holds it and one more line as tall: the next line is in view to read ahead.
 */
export function pageTurnDelta(line: { readonly top: number; readonly height: number }, band: Band): number | null {
  const roomForNext = line.top + 2 * line.height + LINE_GAP <= band.bottom
  if (line.top >= band.top && roomForNext) return null
  return line.top - band.top - LINE_GAP
}

/** The part of the scroller (or the window) that the cover does not hide. */
function visibleBand(scroller: HTMLElement | null, cover: HTMLElement | null): Band {
  const view = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight }
  const coverBottom = cover ? cover.getBoundingClientRect().bottom : view.top
  return { top: Math.max(view.top, coverBottom), bottom: view.bottom }
}
