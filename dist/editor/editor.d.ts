/**
 * The editor's branching undo history over one score, vim-like: every edit adds a
 * node under the current one, so undoing and editing again starts a new branch and
 * the abandoned branch stays reachable through {@link ScoreEditor.jumpTo}.
 */
import { model, Settings } from "@coderline/alphatab";
import type { ScoreCommand } from "./change.ts";
/**
 * One node of the history: the command that leads from the parent's state of the
 * score to this one. Nodes are immutable except `activeChild`, which records the
 * branch `redo` follows, and the tree is append-only, so a node stays valid as
 * long as its editor does.
 */
export interface ScoreHistoryNode {
    /** Stable within one editor, for a UI that tracks the tree across updates. */
    readonly id: number;
    /** The command that turns the parent's state into this one's; null at the root. */
    readonly command: ScoreCommand | null;
    /** The exact inverse of `command`, captured when it was applied; null at the root. */
    readonly inverse: ScoreCommand | null;
    readonly parent: ScoreHistoryNode | null;
    readonly children: ScoreHistoryNode[];
    /** The child that `redo` follows from here; the last branch edited below this node. */
    activeChild: ScoreHistoryNode | null;
}
/**
 * The editor engine over one alphaTab score: commands in, undo and redo out.
 *
 * After every application the editor settles the score with `score.finish`,
 * which is how alphaTab rebuilds its derived state (beat chaining, note pitches,
 * bar numbers) after the importer builds a score; a command never has to.
 */
export declare class ScoreEditor {
    /** The score the editor edits; the same object throughout, so a player or renderer can hold it. */
    readonly score: model.Score;
    private readonly settings;
    private readonly root;
    private current;
    private nextId;
    constructor(score: model.Score, settings?: Settings);
    /** The node the editor sits on: the root before the first command. */
    get head(): ScoreHistoryNode;
    /** Whether `undo` has something to undo. */
    get canUndo(): boolean;
    /** Whether `redo` has something to redo. */
    get canRedo(): boolean;
    /** Applies a command and makes it the newest edit. Editing after an undo starts a new branch. */
    do(command: ScoreCommand): void;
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
    /** Moves to any node of the history, undoing and redoing along the path. */
    jumpTo(node: ScoreHistoryNode): void;
    /** Makes `node` the newest edit under its parent, as an edit arriving now would. */
    private append;
    private settle;
}
