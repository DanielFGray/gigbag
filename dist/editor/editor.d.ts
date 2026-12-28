/**
 * The editor's branching undo history over one score, vim-like: every edit adds a
 * node under the current one, so undoing and editing again starts a new branch and
 * the abandoned branch stays reachable through {@link ScoreEditor.jumpTo}.
 */
import { Settings, type model } from "@coderline/alphatab";
import { type ScoreChange, type ScoreCommand } from "./change.ts";
/**
 * One node of the history: the command that leads from the parent's state of the
 * score to this one. Nodes are immutable except `activeChild`, which records the
 * branch `redo` follows, and the tree is append-only, so a node stays valid as
 * long as its editor does.
 */
export interface ScoreHistoryNode {
    /** Stable within one editor, for a UI that tracks the tree across updates. */
    readonly id: number;
    /** How many edits lead here from the root. */
    readonly depth: number;
    /** The command that turned the parent's state into this one's; null at the root. */
    readonly command: ScoreCommand | null;
    /** What the command changed, with all that followed from it; empty at the root. */
    readonly change: ScoreChange;
    readonly parent: ScoreHistoryNode | null;
    readonly children: ScoreHistoryNode[];
    /** The child that `redo` follows from here; the last branch edited below this node. */
    activeChild: ScoreHistoryNode | null;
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
export declare class ScoreEditor {
    /** The score the editor edits; the same object throughout, so a player or renderer can hold it. */
    readonly score: model.Score;
    private readonly settings;
    private readonly root;
    private readonly nodes;
    private readonly record;
    private current;
    private nextId;
    /** Settles the score, so that its first state is one an undo can come back to. */
    constructor(score: model.Score, settings?: Settings);
    /** The node the editor sits on: the root before the first command. */
    get head(): ScoreHistoryNode;
    /** Whether `undo` has something to undo. */
    get canUndo(): boolean;
    /** Whether `redo` has something to redo. */
    get canRedo(): boolean;
    /**
     * Applies a command and makes it the newest edit. Editing after an undo starts a
     * new branch. False when the command changed nothing, which adds no edit. When the
     * command throws, or leaves a score alphaTab cannot finish, the score is put back
     * as it was and the error is thrown on.
     */
    do(command: ScoreCommand): boolean;
    /** Takes the newest edit back. False when there is nothing to undo. */
    undo(): boolean;
    /** Follows the branch the editor is on, down one edit. False when there is nothing to redo. */
    redo(): boolean;
    /** Undoes back to the score as it was given, returning how many edits that took. */
    undoAll(): number;
    /** Redoes down the branch the editor is on, to its newest edit, returning how many steps that took. */
    redoAll(): number;
    /** The branches open at the current node: its children, oldest edit first. */
    branches(): readonly ScoreHistoryNode[];
    /** Moves to any node of the history. `redo` then follows the branch the jump went down. */
    jumpTo(node: ScoreHistoryNode): void;
}
