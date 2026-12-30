import { Effect } from "effect";
import { ScoreRenderError } from "./render.ts";
import type { StaticScore } from "./static.ts";
export interface PngOptions {
    /** alphaTab's `dist/font` folder, which holds Bravura.otf. */
    readonly fontDirectory: string;
    /**
     * TrueType or OpenType files (.ttf, .otf, .ttc) for the titles, fret numbers
     * and other words. resvg skips any other file, a web font (.woff, .woff2)
     * included, without an error, and leaves the words out. No system fonts are
     * read, so a score draws the same on every machine. A family the score asks
     * for (Arial and Georgia by default) and these files lack is drawn in the
     * first of them; give bold and italic files to have those styles.
     */
    readonly textFonts: readonly [string, ...Array<string>];
    /** Width of the picture in pixels; its height follows. Defaults to the score's width. */
    readonly width?: number;
}
/**
 * A drawn score as a PNG on white, for link previews and thumbnails, where a
 * browser loads no fonts for an SVG. Runs on a server: it reads font files
 * from disk and needs resvg's native module.
 */
export declare const renderScorePng: (score: {
    readonly width: number;
    readonly height: number;
    readonly musicFontSize: number;
    readonly parts: readonly {
        readonly y: number;
        readonly height: number;
        readonly svg: string;
    }[];
}, options: PngOptions) => Effect.Effect<Uint8Array<ArrayBuffer>, ScoreRenderError, never>;
/** {@link renderScorePng} for callers outside Effect. */
export declare const renderScorePngPromise: (score: StaticScore, options: PngOptions) => Promise<Uint8Array>;
