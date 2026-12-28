import type { model } from "@coderline/alphatab"

/** The rhythm alphaTab read, bar by bar: duration, then "r" for a rest, "." for a dot, "[n/d]" for a tuplet, "~" for a tie. */
export const rhythmOfScore = (score: model.Score): string =>
  score.tracks[0]!.staves[0]!.bars.map((bar) =>
    bar.voices[0]!.beats.map((beat) => {
      const tuplet = beat.tupletNumerator > 0 ? `[${beat.tupletNumerator}/${beat.tupletDenominator}]` : ""
      const tie = beat.notes.some((note) => note.isTieDestination) ? "~" : ""
      return `${beat.duration}${beat.isRest ? "r" : ""}${".".repeat(beat.dots)}${tuplet}${tie}`
    }).join(" "),
  ).join(" | ")
