import { describe, expect, test } from "bun:test"
import { command } from "./change.ts"

describe("command", () => {
  test("a command followed by its inverse leaves the state as it was", () => {
    const state = { title: "start" }
    const set = command(
      "set",
      (s) => ((s as typeof state).title = "new"),
      (s) => ((s as typeof state).title = "start"),
    )
    set.apply(state as never)
    expect(state.title).toBe("new")
    set.apply(state as never).apply(state as never)
    expect(state.title).toBe("start")
  })

  test("the inverse of the inverse acts as the command again", () => {
    const state = { title: "start" }
    const set = command(
      "set",
      (s) => ((s as typeof state).title = "new"),
      (s) => ((s as typeof state).title = "start"),
    )
    const inverse = set.apply(state as never)
    expect(state.title).toBe("new")
    inverse.apply(state as never)
    expect(state.title).toBe("start")
    inverse.apply(state as never).apply(state as never)
    expect(state.title).toBe("new")
  })

  test("the inverse keeps the label, so the undo list names the edit either way", () => {
    const set = command(
      "rename",
      () => undefined,
      () => undefined,
    )
    expect(set.label).toBe("rename")
    expect(set.apply({} as never).label).toBe("rename")
  })
})
