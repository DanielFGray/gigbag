import { type model, type Settings } from "@coderline/alphatab";
import { type Parts } from "../player/parts.ts";
import { type EntryPadSlot, type PadPlacement } from "./entry-pad.tsx";
export type { PadPlacement };
export type NotationEditorSlot = EntryPadSlot | "root" | "toolbar" | "button" | "frame" | "score" | "column" | "cursor" | "target" | "status" | "warnings" | "hint";
/** One change to the score, as the app hears of it. */
export interface ScoreEdit {
    /** Where the pad was when the change was made. */
    readonly placement: PadPlacement;
    /** The score, changed in place. */
    readonly score: model.Score;
}
export interface NotationEditorProps {
    /** The score to edit, in place. Another object, or another track, starts the editor again. */
    score: model.Score;
    /** The track to edit, as an index into the score's tracks. Only that track is drawn. */
    track?: number;
    /** Called after each change, undo and redo included. */
    onEdit?: (edit: ScoreEdit) => void;
    /** Where the pad starts; its dock button moves it. */
    defaultPlacement?: PadPlacement;
    /** Edits alphaTab's settings before the API is built. */
    configure?: (settings: Settings) => void;
    /** The accessible name of the score area. */
    label?: string;
    parts?: Parts<NotationEditorSlot>;
}
/**
 * Tap a slot to put the cursor there, and write with the pad: frets or drum pieces, rests, note values, ties,
 * ghost notes, accents and dynamics. The pad floats by the note, under the bar where there is no room beside it,
 * or docks under the score. Drag a placed note to another beat or string (a drum hit to another beat). The keys of
 * `TabEditor` work too. The staff is drawn as the file shows it, plus tab for a part with strings. alphaTab draws
 * accents on standard notation only, so on a tab-only staff the status line is what names them. Browser only.
 *
 * Only the first voice of a bar is edited. A note in a second voice is drawn, but the cursor does not find it: a
 * drum hit there reads as not hit, and its piece writes another in the first voice.
 *
 * A track with no tab or drum staff shows a line saying so, and is never changed.
 *
 * The kit sets only the layout the pad and the overlays need; each part carries `data-part`. The pad docks with
 * `position: sticky`, so it stays at the bottom of the window while the editor fills it.
 */
export declare function NotationEditor(props: NotationEditorProps): import("react").JSX.Element;
