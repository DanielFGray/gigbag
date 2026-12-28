import { describe, expect, test } from "bun:test"
import type { KeyPress } from "../player/keyboard.ts"
import { actionForKey } from "./tab-keys.ts"

const press = (key: string, held: Partial<KeyPress> = {}): KeyPress => ({
  key,
  code: "",
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  metaKey: false,
  repeat: false,
  ...held,
})

describe("keys", () => {
  test("digits are frets, timed", () => {
    expect(actionForKey(press("7"), 1234)).toEqual({ type: "digit", digit: 7, atMs: 1234 })
  })

  test("a held digit does not repeat", () => {
    expect(actionForKey(press("7", { repeat: true }), 0)).toBeNull()
  })

  test("arrows move between beats and strings", () => {
    expect(actionForKey(press("ArrowRight"), 0)).toEqual({ type: "move", by: 1 })
    expect(actionForKey(press("ArrowUp"), 0)).toEqual({ type: "string", by: -1 })
  })

  test("letters name techniques, in either case", () => {
    expect(actionForKey(press("H", { shiftKey: true }), 0)).toEqual({ type: "technique", technique: "hammer" })
    expect(actionForKey(press("x"), 0)).toEqual({ type: "technique", technique: "dead" })
  })

  test("Ctrl Z undoes and Ctrl Shift Z or Ctrl Y redoes, on Cmd too", () => {
    expect(actionForKey(press("z", { ctrlKey: true }), 0)).toEqual({ type: "undo" })
    expect(actionForKey(press("Z", { metaKey: true, shiftKey: true }), 0)).toEqual({ type: "redo" })
    expect(actionForKey(press("y", { ctrlKey: true }), 0)).toEqual({ type: "redo" })
  })

  test("the browser keeps its other shortcuts", () => {
    expect(actionForKey(press("c", { ctrlKey: true }), 0)).toBeNull()
    expect(actionForKey(press("3", { altKey: true }), 0)).toBeNull()
    expect(actionForKey(press("Tab"), 0)).toBeNull()
  })
})
