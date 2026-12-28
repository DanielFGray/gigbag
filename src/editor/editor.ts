/**
 * The editor's branching undo history over one score, vim-like: every edit adds a
 * node under the current one, so undoing and editing again starts a new branch and
 * the abandoned branch stays reachable through {@link ScoreEditor.jumpTo}.
 */
import { model, Settings } from "@coderline/alphatab"
import type { ScoreCommand } from "./change.ts"

/**
 * One node of the history: the command that leads from the parent's state of the
 * score to this one. Nodes are immutable except `activeChild`, which records the
 * branch `redo` follows, and the tree is append-only, so a node stays valid as
 * long as its editor does.
 */

export interface ScoreHistoryNode {
  /** Stable within one editor, for a UI that tracks the tree across updates. */
  readonly id: number
  /** The command that turns the parent's state into this one's; null at the root. */
  readonly command: ScoreCommand | null
  /** The exact inverse of `command`, captured when it was applied; null at the root. */
  readonly inverse: ScoreCommand | null
  readonly parent: ScoreHistoryNode | null
  readonly children: ScoreHistoryNode[]
  /** The child that `redo` follows from here; the last branch edited below this node. */
  activeChild: ScoreHistoryNode | null
}

/**
 * The editor engine over one alphaTab score: commands in, undo and redo out.
 *
 * After every application the editor settles the score with `score.finish`,
 * which is how alphaTab rebuilds its derived state (beat chaining, note pitches,
 * bar numbers) after the importer builds a score; a command never has to.
 */
export class ScoreEditor {
  /** The score the editor edits; the same object throughout, so a player or renderer can hold it. */
  readonly score: model.Score

  private readonly settings: Settings
  private readonly root: ScoreHistoryNode
  private current: ScoreHistoryNode
  private nextId = 1

  constructor(score: model.Score, settings: Settings = new Settings()) {
    this.score = score
    this.settings = settings
    this.root = { id: 0, command: null, inverse: null, parent: null, children: [], activeChild: null }
    this.current = this.root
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

  /** Applies a command and makes it the newest edit. Editing after an undo starts a new branch. */
  do(command: ScoreCommand): void {
    const inverse = command.apply(this.score)
    this.settle()
    this.append({ id: this.nextId++, command, inverse, parent: this.current, children: [], activeChild: null })
  }

  /** Takes the newest edit back. False when there is nothing to undo. */
  undo(): boolean {
    const { parent, inverse } = this.current
    if (!parent || !inverse) return false
    inverse.apply(this.score)
    this.settle()
    this.current = parent
    return true
  }

  /** Follows the branch the editor is on, down one edit. False when there is nothing to redo. */
  redo(): boolean {
    const next = this.current.activeChild
    if (!next?.command) return false
    next.command.apply(this.score)
    this.settle()
    this.current = next
    return true
  }

  /** Undoes back to the score as it was given, returning how many edits that took. */
  undoAll(): number {
    let steps = 0
    while (this.undo()) steps++
    return steps
  }

  /** Redoes down the branch the editor is on, to its newest edit, returning how many steps that took. */
  redoAll(): number {
    let steps = 0
    while (this.redo()) steps++
    return steps
  }

  /** The branches open at the current node: its children, oldest edit first. */
  branches(): readonly ScoreHistoryNode[] {
    return this.current.children
  }

  /** Moves to any node of the history, undoing and redoing along the path. */
  jumpTo(node: ScoreHistoryNode): void {
    if (rootOf(node) !== this.root) throw new Error("the node belongs to another editor's history")
    const onPath = new Set<ScoreHistoryNode>()
    for (let n: ScoreHistoryNode | null = node; n; n = n.parent) onPath.add(n)
    while (!onPath.has(this.current)) this.undo()
    const path: ScoreHistoryNode[] = []
    for (let n = node; n.parent; n = n.parent) path.unshift(n)
    for (const next of path.slice(path.indexOf(this.current) + 1)) {
      next.command!.apply(this.score)
      this.settle()
      this.current.activeChild = next
      this.current = next
    }
  }

  /** Makes `node` the newest edit under its parent, as an edit arriving now would. */
  private append(node: ScoreHistoryNode): void {
    node.parent!.children.push(node)
    node.parent!.activeChild = node
    this.current = node
  }

  private settle(): void {
    const seeded: model.Beat[] = []
    for (const track of this.score.tracks) {
      const beat = track.staves[0]?.bars[0]?.voices[0]?.beats[0]
      if (beat && beat.getAutomation(model.AutomationType.Instrument) === null) seeded.push(beat)
    }
    this.score.finish(this.settings)
    for (const beat of seeded) {
      // Beat.finish seeds each track's first beat with an instrument automation
      // when it has none, which would accumulate as the first bar moves; take the
      // seed back.
      beat.automations = beat.automations.filter((a) => a.type !== model.AutomationType.Instrument)
    }
  }
}

/** The top of a node's branch: the root its editor built it from. */
function rootOf(node: ScoreHistoryNode): ScoreHistoryNode {
  let n = node
  while (n.parent) n = n.parent
  return n
}
