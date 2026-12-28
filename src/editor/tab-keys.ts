import type { KeyPress } from "../player/keyboard.ts"
import type { TabCommand, Technique } from "./tab-edit.ts"

/** What a key does in the tab editor: a command, an undo step, or nothing. */
export type TabKeyAction = TabCommand | { readonly type: "undo" } | { readonly type: "redo" }

/** The letter for each technique, which the toolbar also shows. */
export const TECHNIQUE_KEYS: ReadonlyArray<readonly [Technique, string, string]> = [
  ["hammer", "h", "Hammer-on or pull-off"],
  ["slide", "s", "Slide"],
  ["bend", "b", "Bend"],
  ["vibrato", "v", "Vibrato"],
  ["palmMute", "p", "Palm mute"],
  ["dead", "x", "Dead note"],
  ["tie", "l", "Tie"],
  ["harmonic", "n", "Harmonic"],
]

/** Every key the editor takes, for its help. */
export const KEY_HELP: ReadonlyArray<readonly [string, string]> = [
  ["0–9", "Fret on this string (two quick digits make 10 to 30)"],
  ["← →", "Previous or next beat; past the end, a new beat"],
  ["↑ ↓", "Higher or lower string"],
  ["Delete", "Remove the note, then the beat"],
  ["I", "Insert a beat before this one"],
  ["+ −", "Shorter or longer note"],
  [".", "Dotted"],
  ["T", "Triplet"],
  ["R", "Rest"],
  ...TECHNIQUE_KEYS.map(([, key, name]) => [key.toUpperCase(), name] as const),
  ["Ctrl Z", "Undo (Ctrl Shift Z or Ctrl Y to redo)"],
]

/**
 * The action for a key press, or null for a key the editor leaves to the page.
 * With Ctrl, Alt or Cmd held, only undo and redo are taken, so the browser's
 * own shortcuts keep working. `atMs` times a digit, so two quick digits join.
 */
export function actionForKey(press: KeyPress, atMs: number): TabKeyAction | null {
  const key = press.key.toLowerCase()
  if (press.ctrlKey || press.metaKey) {
    if (key === "z") return { type: press.shiftKey ? "redo" : "undo" }
    if (key === "y") return { type: "redo" }
    return null
  }
  if (press.altKey) return null
  switch (press.key) {
    case "ArrowLeft":
      return { type: "move", by: -1 }
    case "ArrowRight":
      return { type: "move", by: 1 }
    case "ArrowUp":
      return { type: "string", by: -1 }
    case "ArrowDown":
      return { type: "string", by: 1 }
    case "Backspace":
    case "Delete":
      return { type: "delete" }
    case "Insert":
      return { type: "insertBeat" }
    case "+":
    case "=":
      return { type: "shorter" }
    case "-":
    case "_":
      return { type: "longer" }
    case ".":
      return { type: "dot" }
  }
  if (/^[0-9]$/.test(press.key)) return press.repeat ? null : { type: "digit", digit: Number(press.key), atMs }
  if (key === "i") return { type: "insertBeat" }
  if (key === "t") return { type: "triplet" }
  if (key === "r") return { type: "rest" }
  const technique = TECHNIQUE_KEYS.find(([, letter]) => letter === key)
  return technique === undefined ? null : { type: "technique", technique: technique[0] }
}
