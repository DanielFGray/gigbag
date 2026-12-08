import type { IScrollHandler } from "@coderline/alphatab";
/**
 * Follow-scroll that turns pages instead of moving on every line. While the score plays, the view stays still as
 * long as the playing line and room for the next one are in view. When the line runs low, or out of view, the view
 * scrolls so that the line sits just below `cover()`: the element that covers the top of the view, such as the
 * app's sticky toolbar. It is measured at each scroll, because its height can change (a toolbar that wraps on a
 * phone, a header that hides itself). With no cover, the line goes to the top of the view.
 *
 * `host` is the element alphaTab draws into; `scroller()` gives the element that scrolls it, or `null` for the window.
 */
export declare function pageTurnScrollHandler(host: HTMLElement, scroller: () => HTMLElement | null, cover: () => HTMLElement | null): IScrollHandler;
/** A vertical span in viewport coordinates. */
export interface Band {
    readonly top: number;
    readonly bottom: number;
}
/**
 * How far to scroll so the playing line sits just below the top of the band, or null to stay. The line stays while
 * it starts inside the band and the band holds it and one more line as tall: the next line is in view to read ahead.
 */
export declare function pageTurnDelta(line: {
    readonly top: number;
    readonly height: number;
}, band: Band): number | null;
