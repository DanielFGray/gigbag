import type { KeyPress } from "../player/keyboard.ts";
import type { EntryAction } from "./entry-session.ts";
/** Every key the editor takes, for its help. */
export declare const KEY_HELP: ReadonlyArray<readonly [string, string]>;
/**
 * The action for a key press, or null for a key the editor leaves to the page.
 * With Ctrl, Alt or Cmd held, only undo and redo are taken, so the browser's
 * own shortcuts keep working. `atMs` times a digit, so two quick digits join.
 */
export declare function actionForKey(press: KeyPress, atMs: number): EntryAction | null;
