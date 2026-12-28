import { describe, expect, test } from "bun:test"
import { EMPTY_TAB, initialState, type TabCommand } from "./tab-edit.ts"
import { record, redo, startHistory, undo, type TabHistory } from "./tab-history.ts"

const run = (history: TabHistory, ...commands: Array<TabCommand>) => commands.reduce(record, history)
const digit = (value: number, atMs: number): TabCommand => ({ type: "digit", digit: value, atMs })

describe("undo", () => {
  test("restores the text and the cursor the change was made at", () => {
    const start = startHistory(initialState(EMPTY_TAB))
    const edited = run(start, { type: "string", by: 1 }, digit(3, 0), { type: "string", by: 1 })
    const undone = undo(edited)
    expect(undone.present.tex).toBe(start.present.tex)
    expect(undone.present.cursor.string).toBe(2)
  })

  test("cursor moves are not steps", () => {
    const edited = run(
      startHistory(initialState(EMPTY_TAB)),
      digit(3, 0),
      { type: "string", by: 1 },
      { type: "select", bar: 0, beat: 0, string: 4 },
    )
    expect(edited.past).toHaveLength(1)
  })

  test("a joined fret is one step", () => {
    const start = startHistory(initialState(EMPTY_TAB))
    const edited = run(start, digit(1, 0), digit(2, 100))
    expect(edited.past).toHaveLength(1)
    expect(undo(edited).present.tex).toBe(start.present.tex)
  })

  test("frets typed apart are two steps", () => {
    const edited = run(startHistory(initialState(EMPTY_TAB)), digit(1, 0), digit(2, 5000))
    expect(edited.past).toHaveLength(2)
  })

  test("redo puts a change back, and a new change drops what was undone", () => {
    const edited = run(startHistory(initialState(EMPTY_TAB)), digit(3, 0))
    const undone = undo(edited)
    expect(redo(undone).present.tex).toBe(edited.present.tex)
    expect(run(undone, digit(5, 9000)).future).toHaveLength(0)
  })

  test("with nothing to undo or redo, nothing changes", () => {
    const start = startHistory(initialState(EMPTY_TAB))
    expect(undo(start)).toBe(start)
    expect(redo(start)).toBe(start)
  })
})
