/**
 * The editor engine: commands on alphaTab's score model, with the score's own
 * undo history. It serves the notation view; the chart view keeps its own undo.
 * `change` is the command contract, `editor` holds the branching history, and
 * `commands` ships the first commands.
 */
import type { model } from "@coderline/alphatab"

/** One edit to the score. */
export interface ScoreCommand {
  /** The change in words the undo list shows. */
  readonly label: string
  /**
   * Makes the change on the score, in place, and returns the command that reverses
   * it exactly: applying it and then its inverse leaves the score as it was, and so
   * does the reverse order. The command may read the score as it is to capture what
   * its inverse needs (an old value, the objects a removal takes out). It must
   * change nothing when it throws, so a rejected edit leaves the history intact.
   */
  apply(score: model.Score): ScoreCommand
}

/**
 * Builds a command from its change and its inverse, both plain score mutations.
 * The inverse of the inverse is the change itself, so one pair serves both directions.
 */
export function command(
  label: string,
  forward: (score: model.Score) => void,
  reverse: (score: model.Score) => void,
): ScoreCommand {
  return {
    label,
    apply(score) {
      forward(score)
      return command(label, reverse, forward)
    },
  }
}
