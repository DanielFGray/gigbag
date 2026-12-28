import { applyCommand, type TabCommand, type TabState } from "./tab-edit.ts"

/**
 * Undo and redo over tab states. Each change of the text is one step, and a
 * step restores the cursor it was made from. Cursor moves are not steps. A
 * second digit that joins the first into one fret (1 then 2 is 12) is part of
 * the first's step, so one undo takes the whole fret away.
 */
export interface TabHistory {
  readonly past: ReadonlyArray<TabState>
  readonly present: TabState
  readonly future: ReadonlyArray<TabState>
}

/** The most steps kept to undo. */
export const MAX_UNDO = 200

export const startHistory = (state: TabState): TabHistory => ({ past: [], present: state, future: [] })

export function record(history: TabHistory, command: TabCommand): TabHistory {
  const before = history.present
  const next = applyCommand(before, command)
  if (next.tex === before.tex) return { ...history, present: next }
  const joined =
    command.type === "digit" &&
    before.typed !== null &&
    next.typed !== null &&
    next.typed.fret === before.typed.fret * 10 + command.digit
  if (joined) return { ...history, present: next, future: [] }
  return { past: [...history.past, before].slice(-MAX_UNDO), present: next, future: [] }
}

export function undo(history: TabHistory): TabHistory {
  const previous = history.past.at(-1)
  if (previous === undefined) return history
  return {
    past: history.past.slice(0, -1),
    present: { ...previous, typed: null },
    future: [history.present, ...history.future],
  }
}

export function redo(history: TabHistory): TabHistory {
  const [next, ...rest] = history.future
  if (next === undefined) return history
  return { past: [...history.past, history.present], present: { ...next, typed: null }, future: rest }
}
