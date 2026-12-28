/**
 * The editor's branching undo history over one score, vim-like: every edit adds a
 * node under the current one, so undoing and editing again starts a new branch and
 * the abandoned branch stays reachable through {@link ScoreEditor.jumpTo}.
 */
import { Settings, type model } from "@coderline/alphatab"
import { ScoreRecord, writeChange, type ScoreChange, type ScoreCommand } from "./change.ts"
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
  /** How many edits lead here from the root. */
  readonly depth: number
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
 * All edits must go through `do`. The editor compares the score with what it last
 * saw, so a change made to the score directly counts as part of the next edit:
 * recorded with it, and taken back with it when it fails.
 */
export class ScoreEditor {
  /** The score the editor edits; the same object throughout, so a player or renderer can hold it. */
  readonly score: model.Score

  private readonly settings: Settings
  private readonly root: ScoreHistoryNode
  private readonly nodes = new Set<ScoreHistoryNode>()
  private readonly record: ScoreRecord
  private current: ScoreHistoryNode
  private nextId = 1

  /** Settles the score, so that its first state is one an undo can come back to. */
  constructor(score: model.Score, settings: Settings = new Settings()) {
    this.score = score
    this.settings = settings
    this.root = { id: 0, depth: 0, command: null, change: [], parent: null, children: [], activeChild: null }
    this.nodes.add(this.root)
    this.current = this.root
    settle(score, settings)
    this.record = new ScoreRecord(score)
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
    try {
      liftFermatas(this.score)
      command.apply(this.score)
      settle(this.score, this.settings)
    } catch (error) {
      const failed = this.record.take()
      writeChange(failed, "before")
      settle(this.score, this.settings)
      this.record.follow(failed, "before")
      throw error
    }
    const change = this.record.take()
    if (change.length === 0) return false
    const node = {
      id: this.nextId++,
      depth: this.current.depth + 1,
      command,
      change,
      parent: this.current,
      children: [],
      activeChild: null,
    }
    this.nodes.add(node)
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
    const steps = this.current.depth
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
    if (!this.nodes.has(node)) throw new Error("the node belongs to another editor's history")
    // Up from both ends to the node they share, so a step costs one edit however long the history is.
    const down: ScoreHistoryNode[] = []
    let from = this.current
    let to = node
    while (from !== to) {
      if (from.depth >= to.depth) {
        writeChange(from.change, "before")
        from = from.parent!
      } else {
        down.push(to)
        to = to.parent!
      }
    }
    if (from === this.current && down.length === 0) return
    down.reverse()
    for (const redone of down) {
      writeChange(redone.change, "after")
      redone.parent!.activeChild = redone
    }
    settle(this.score, this.settings)
    for (let undone = this.current; undone !== from; undone = undone.parent!)
      this.record.follow(undone.change, "before")
    for (const redone of down) this.record.follow(redone.change, "after")
    this.current = node
  }
}
