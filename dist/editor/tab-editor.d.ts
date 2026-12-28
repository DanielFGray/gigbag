import { Settings } from "@coderline/alphatab";
import { type Parts } from "../player/parts.ts";
import { type TabPosition } from "./tab-session.ts";
export type TabEditorSlot = "root" | "toolbar" | "group" | "button" | "frame" | "score" | "column" | "cursor" | "status" | "warnings" | "hint" | "help";
export type TabEditorProps = {
    /**
     * The score as alphaTex. The editor starts from it, and starts again from it when it changes to a text the
     * editor did not write; the text it writes comes back through `onChange`.
     */
    tex: string;
    /** Called with the new text after each change. Not called for cursor moves, nor before the first change. */
    onChange?: (tex: string) => void;
    /** The track to edit, as an index into the score's tracks. Only that track is drawn. */
    track?: number;
    /** Edits alphaTab's settings before the API is built, as `useScorePlayer`'s `configure` does. */
    configure?: (settings: Settings) => void;
    /** The accessible name of the score area. */
    label?: string;
    parts?: Parts<TabEditorSlot>;
};
/**
 * A tab editor for one guitar track, worked from the keyboard: digits write frets, arrows move between beats
 * and strings, letters add techniques, and a click on a string puts the cursor there. alphaTab draws the score,
 * standard notation included when the track's staff shows it, and the editor draws its cursor over the tab.
 * Toolbar buttons do what their keys do and keep the focus on the score. Browser only: it reads `location`.
 *
 * A blank `tex` starts as an empty guitar part. A part with no stringed staff, or text alphaTab cannot read, shows
 * a line saying so in the status part, and the editor never changes it.
 *
 * Keys the editor uses stop at it, so an app's own shortcuts and a rich-text editor around it do not act on them.
 * A rich-text editor that reads keys before they reach the page, as ProseMirror does, must also be told to leave
 * events from inside the editor alone (for tiptap, a node view's `stopEvent`).
 *
 * The kit adds no styling. Each part carries `data-part`, and buttons carry `data-pressed` as the player's do.
 * The cursor and column are absolutely placed inside the frame, which the app should leave positioned.
 */
export declare function TabEditor(props: TabEditorProps): import("react").JSX.Element;
/** The status line: where the cursor is and what it is on. */
export declare function describe(position: TabPosition): string;
/** A length in ticks as words: "a quarter note", "2 eighth notes". */
export declare function lengthWords(ticks: number): string;
