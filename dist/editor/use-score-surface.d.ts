/**
 * alphaTab under an editor: the API's life, drawing the edited track again after
 * each edit, and where the cursor's slots are on the drawing. Browser only.
 */
import { type RefObject } from "react";
import { Settings, type model } from "@coderline/alphatab";
import { type Slot } from "./entry-session.ts";
import { type Row } from "./rows.ts";
export interface Rect {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
}
export interface SlotBox {
    /** Over the beat, across the whole staff. */
    readonly column: Rect;
    /** Over the slot's string or piece. */
    readonly cell: Rect;
    /** The drawn bar. */
    readonly bar: Rect;
}
/** A slot found under a point. `row` is undefined where the point names none. */
export interface PointSlot {
    readonly bar: number;
    readonly beat: number;
    readonly row: number | undefined;
}
export interface ScoreSurface {
    /** Counts alphaTab's finished drawings; a box is good until it changes. */
    readonly renders: number;
    /** Where a slot is, relative to the frame; null until it has been drawn. */
    boxOf(slot: Slot): SlotBox | null;
    /** The slot under a point of the window. */
    slotAt(clientX: number, clientY: number): PointSlot | null;
}
export interface ScoreSurfaceOptions {
    /** The element alphaTab draws into. */
    readonly host: RefObject<HTMLDivElement | null>;
    /** The positioned element that overlays are placed in. */
    readonly frame: RefObject<HTMLDivElement | null>;
    readonly score: model.Score;
    readonly track: number;
    /** The session's rows, which its cursor counts. */
    readonly rows: ReadonlyArray<Row>;
    /** Changes when the score has been edited in place. */
    readonly edits: number;
    /** Edits alphaTab's settings before the API is built. */
    readonly configure: ((settings: Settings) => void) | undefined;
}
export declare function useScoreSurface({ host, frame, score, track, rows, edits, configure, }: ScoreSurfaceOptions): ScoreSurface;
