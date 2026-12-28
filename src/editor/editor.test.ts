import { describe, expect, test } from "bun:test"
import { command } from "./change.ts"
import { ScoreEditor } from "./editor.ts"
import { scoreOf, SONG } from "../../test/score.ts"

/** A command that sets the score's title, the cheapest whole-state change to drive the tree with. */
function setTitle(editor: ScoreEditor, title: string) {
  const score = editor.score
  const previous = score.title
  return command(
    `title ${title}`,
    () => (score.title = title),
    () => (score.title = previous),
  )
}

describe("ScoreEditor", () => {
  test("applies a command and records it as the newest edit", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    expect(editor.canUndo).toBe(false)
    expect(editor.canRedo).toBe(false)
    editor.do(setTitle(editor, "New"))
    expect(editor.score.title).toBe("New")
    expect(editor.head.command?.label).toBe("title New")
    expect(editor.canUndo).toBe(true)
    expect(editor.canRedo).toBe(false)
  })

  test("undo takes the newest edit back and redo brings it again", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    const original = editor.score.title
    editor.do(setTitle(editor, "New"))
    expect(editor.undo()).toBe(true)
    expect(editor.score.title).toBe(original)
    expect(editor.head.command).toBeNull()
    expect(editor.canUndo).toBe(false)
    expect(editor.redo()).toBe(true)
    expect(editor.score.title).toBe("New")
    expect(editor.undo()).toBe(true)
    expect(editor.undo()).toBe(false)
  })

  test("undoAll and redoAll walk the whole branch and count the steps", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    const original = editor.score.title
    editor.do(setTitle(editor, "One"))
    editor.do(setTitle(editor, "Two"))
    editor.do(setTitle(editor, "Three"))
    expect(editor.undoAll()).toBe(3)
    expect(editor.score.title).toBe(original)
    expect(editor.redoAll()).toBe(3)
    expect(editor.score.title).toBe("Three")
  })

  test("editing after an undo branches, and the abandoned branch stays reachable", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    editor.do(setTitle(editor, "One"))
    editor.do(setTitle(editor, "Two"))
    editor.undo()
    editor.do(setTitle(editor, "Three"))
    const fork = editor.head.parent!
    expect(editor.score.title).toBe("Three")
    expect(fork.children.length).toBe(2)

    editor.jumpTo(fork.children[0]!)
    expect(editor.score.title).toBe("Two")
    editor.jumpTo(fork.children[1]!)
    expect(editor.score.title).toBe("Three")
  })

  test("redo follows the branch that was edited last, until a jump picks another", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    editor.do(setTitle(editor, "One"))
    editor.do(setTitle(editor, "Two"))
    editor.undo()
    editor.do(setTitle(editor, "Three"))
    editor.undoAll()
    expect(editor.redoAll()).toBe(2)
    expect(editor.score.title).toBe("Three")

    editor.undoAll()
    editor.jumpTo(editor.branches()[0]!)
    editor.jumpTo(editor.head.children[0]!)
    editor.undoAll()
    expect(editor.redoAll()).toBe(2)
    expect(editor.score.title).toBe("Two")
  })

  test("jumpTo reaches a middle node from anywhere on the tree", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    editor.do(setTitle(editor, "One"))
    const first = editor.head
    editor.do(setTitle(editor, "Two"))
    const second = editor.head
    editor.undoAll()
    editor.jumpTo(first)
    expect(editor.score.title).toBe("One")
    editor.jumpTo(second)
    expect(editor.score.title).toBe("Two")
    editor.undoAll()
    editor.jumpTo(first)
    expect(editor.score.title).toBe("One")
  })

  test("jumpTo refuses a node that belongs to another editor's history", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    const other = new ScoreEditor(scoreOf(SONG))
    other.do(setTitle(other, "Other"))
    expect(() => editor.jumpTo(other.head)).toThrow("another editor")
  })

  test("a node keeps its identity and its place in the tree across edits", () => {
    const editor = new ScoreEditor(scoreOf(SONG))
    editor.do(setTitle(editor, "One"))
    const node = editor.head
    editor.do(setTitle(editor, "Two"))
    editor.undoAll()
    editor.jumpTo(node)
    expect(editor.head).toBe(node)
    expect(node.id).toBe(1)
    expect(node.parent!.id).toBe(0)
  })
})
