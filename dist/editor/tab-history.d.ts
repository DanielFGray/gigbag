import { type TabCommand, type TabState } from "./tab-edit.ts";
/**
 * Undo and redo over tab states. Each change of the text is one step, and a
 * step restores the cursor it was made from. Cursor moves are not steps. A
 * second digit that joins the first into one fret (1 then 2 is 12) is part of
 * the first's step, so one undo takes the whole fret away.
 */
export interface TabHistory {
    readonly past: ReadonlyArray<TabState>;
    readonly present: TabState;
    readonly future: ReadonlyArray<TabState>;
}
/** The most steps kept to undo. */
export declare const MAX_UNDO = 200;
export declare const startHistory: (state: TabState) => TabHistory;
export declare function record(history: TabHistory, command: TabCommand): TabHistory;
export declare function undo(history: TabHistory): TabHistory;
export declare function redo(history: TabHistory): TabHistory;
