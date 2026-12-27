import { type Settings } from "@coderline/alphatab";
/** Draws in `css`, the text color around the score, with staff lines and bar lines fainter. */
export declare function inkFrom(settings: Settings, css: string): void;
/**
 * Calls `onChange` when the page's theme may have changed. An app marks its theme with a class, a `data-theme`
 * attribute or an inline style on the root element, so a change to one of them is the signal. An app that follows
 * the OS color scheme through `prefers-color-scheme` changes its colors with no attribute change, so the dark-scheme
 * query's change event is a signal too. Returns the function that stops watching.
 */
export declare function observeTheme(onChange: () => void, root?: HTMLElement): () => void;
/**
 * Calls `onChange` with `element`'s computed text color only when it changes
 * after a theme signal, so unrelated `<html>` mutations (such as scroll-lock
 * styles) do not re-render alphaTab.
 */
export declare function observeInk(element: HTMLElement, onChange: (color: string) => void, root?: HTMLElement): () => void;
