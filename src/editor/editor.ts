/**
 * The editor's branching undo history over one score, vim-like: every edit adds a
 * node under the current one, so undoing and editing again starts a new branch and
 * the abandoned branch stays reachable through {@link ScoreEditor.jumpTo}.
 */
import { Settings, type model } from "@coderline/alphatab"
import { changeSince, readState, writeChange, type ScoreChange, type ScoreCommand } from "./change.ts"
import { liftFermatas, settle } from "./settle.ts"

/**
 * One node of the history: the command that leads from the parent's state of the
 * score to this one. Nodes are immutable except `activeChild`, which records the
 * branch `redo` follows, and the tree is append-only, so a node stays valid as
 * long as its editor does.
 */
export interface ScoreHistoryNode {
  /** Stable within one editor, for a UI that tracks the tree across updates. */
  readonly id: number
  /** The command that turned the parent's state into this one's; null at the root. */
  readonly command: ScoreCommand | null
  /** What the command changed, with all that followed from it; empty at the root. */
  readonly change: ScoreChange
  readonly parent: ScoreHistoryNode | null
  readonly children: ScoreHistoryNode[]
  /** The child that `redo` follows from here; the last branch edited below this node. */
  activeChild: ScoreHistoryNode | null
}

/**
 * The editor engine over one alphaTab score: commands in, undo and redo out.
 *
 * Undo and redo are exact for every command. alphaTab's `score.finish` rewrites
 * notes the command never named (it takes the hammer-on off a note whose target
 * went, and gives a tied note its origin's fret), so the editor records what the
 * whole edit changed, `finish` included, and writes that back. A redo restores the
 * objects the edit made, so later edits that hold them still apply.
 *
 * All edits must go through `do`: the history does not know of a change made to the
 * score directly.
 */
export class ScoreEditor {
  /** The score the editor edits; the same object throughout, so a player or renderer can hold it. */
  readonly score: model.Score

  private readonly settings: Settings
  private readonly root: ScoreHistoryNode
  private current: ScoreHistoryNode
  private nextId = 1

  /** Settles the score, so that its first state is one an undo can come back to. */
  constructor(score: model.Score, settings: Settings = new Settings()) {
    this.score = score
    this.settings = settings
    this.root = { id: 0, command: null, change: [], parent: null, children: [], activeChild: null }
    this.current = this.root
    settle(score, settings)
  }

  /** The node the editor sits on: the root before the first command. */
  get head(): ScoreHistoryNode {
    return this.current
  }

  /** Whether `undo` has something to undo. */
  get canUndo(): boolean {
    return this.current.parent !== null
  }

  /** Whether `redo` has something to redo. */
  get canRedo(): boolean {
    return this.current.activeChild !== null
  }

  /**
   * Applies a command and makes it the newest edit. Editing after an undo starts a
   * new branch. False when the command changed nothing, which adds no edit. When the
   * command throws, or leaves a score alphaTab cannot finish, the score is put back
   * as it was and the error is thrown on.
   */
  do(command: ScoreCommand): boolean {
    const before = readState(this.score)
    try {
      liftFermatas(this.score)
      command.apply(this.score)
      settle(this.score, this.settings)
    } catch (error) {
      writeChange(changeSince(before, this.score), "before")
      settle(this.score, this.settings)
      throw error
    }
    const change = changeSince(before, this.score)
    if (change.length === 0) return false
    const node = { id: this.nextId++, command, change, parent: this.current, children: [], activeChild: null }
    this.current.children.push(node)
    this.current.activeChild = node
    this.current = node
    return true
  }

  /** Takes the newest edit back. False when there is nothing to undo. */
  undo(): boolean {
    if (!this.current.parent) return false
    this.jumpTo(this.current.parent)
    return true
  }

  /** Follows the branch the editor is on, down one edit. False when there is nothing to redo. */
  redo(): boolean {
    if (!this.current.activeChild) return false
    this.jumpTo(this.current.activeChild)
    return true
  }

  /** Undoes back to the score as it was given, returning how many edits that took. */
  undoAll(): number {
    const steps = pathTo(this.current).length - 1
    this.jumpTo(this.root)
    return steps
  }

  /** Redoes down the branch the editor is on, to its newest edit, returning how many steps that took. */
  redoAll(): number {
    let steps = 0
    let tip = this.current
    for (; tip.activeChild; tip = tip.activeChild) steps++
    this.jumpTo(tip)
    return steps
  }

  /** The branches open at the current node: its children, oldest edit first. */
  branches(): readonly ScoreHistoryNode[] {
    return this.current.children
  }

  /** Moves to any node of the history. `redo` then follows the branch the jump went down. */
  jumpTo(node: ScoreHistoryNode): void {
    const down = pathTo(node)
    if (down[0] !== this.root) throw new Error("the node belongs to another editor's history")
    if (node === this.current) return
    const up = pathTo(this.current)
    let shared = 0
    while (shared < up.length && up[shared] === down[shared]) shared++
    for (const undone of up.slice(shared).reverse()) writeChange(undone.change, "before")
    for (const redone of down.slice(shared)) {
      writeChange(redone.change, "after")
      redone.parent!.activeChild = redone
    }
    settle(this.score, this.settings)
    this.current = node
  }
}

/** The nodes from the root down to a node, both included. */
function pathTo(node: ScoreHistoryNode): ReadonlyArray<ScoreHistoryNode> {
  const path: ScoreHistoryNode[] = []
  for (let n: ScoreHistoryNode | null = node; n; n = n.parent) path.push(n)
  return path.reverse()
}
