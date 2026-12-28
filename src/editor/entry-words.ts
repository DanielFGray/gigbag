/** What the editors write out: the status line, bar length warnings and why an edit did not hold. */
import { TICKS_PER_QUARTER } from "../charts/score-bars.ts"
import type { BarLength, EntryAction, EntryPosition, NoteValue } from "./entry-session.ts"
import { TECHNIQUES } from "./tab-techniques.ts"

export const VALUE_NAMES: Record<NoteValue, string> = {
  1: "Whole",
  2: "Half",
  4: "Quarter",
  8: "Eighth",
  16: "Sixteenth",
  32: "Thirty-second",
  64: "Sixty-fourth",
}

export const VALUE_LABELS: Record<NoteValue, string> = { 1: "1", 2: "½", 4: "¼", 8: "⅛", 16: "16", 32: "32", 64: "64" }

/** The status line: where the cursor is and what it is on. */
export function describe(position: EntryPosition, drums = false): string {
  const value = `${VALUE_NAMES[position.duration].toLowerCase()}${position.dotted ? ", dotted" : ""}${position.triplet ? ", triplet" : ""}`
  const row = drums ? position.rowName : `string ${position.row} (${position.rowName})`
  const here = position.filled.has(position.row)
  const what = position.rest
    ? "rest"
    : drums
      ? here
        ? "hit"
        : "not hit"
      : position.fret === null
        ? "no note on this string"
        : `fret ${position.fret}`
  const marks = [...position.techniques].map((technique) => ` · ${TECHNIQUES[technique].name.toLowerCase()}`).join("")
  return `Bar ${position.bar + 1}, beat ${position.beat + 1} of ${position.beats} · ${row} · ${value} · ${what}${marks}`
}

/** A bar whose beats do not add up, as a sentence. */
export function barWarning({ bar, ticks, expected }: BarLength): string {
  return `Bar ${bar + 1} is ${lengthWords(Math.abs(ticks - expected))} ${ticks > expected ? "too long" : "short"}.`
}

/** Why a technique did not hold, when it changed nothing. */
export function hintFor(position: EntryPosition, action: EntryAction): string | null {
  if (action.type !== "technique") return null
  if (!position.filled.has(position.row) && position.techniques.size === 0) return "Put a note here first."
  return TECHNIQUES[action.technique].needs ?? null
}

/** A length in ticks as words: "a quarter note", "2 eighth notes". */
export function lengthWords(ticks: number): string {
  for (const [length, name] of LENGTH_NAMES) {
    if (ticks === length) return `a${/^[aeiou8]/.test(name) ? "n" : ""} ${name}`
  }
  for (const [length, name] of LENGTH_NAMES.slice(0, 6)) {
    if (ticks % length === 0) return `${ticks / length} ${name}s`
  }
  return `${(ticks / TICKS_PER_QUARTER).toFixed(2)} quarter notes`
}

const LENGTH_NAMES: ReadonlyArray<readonly [number, string]> = [
  [TICKS_PER_QUARTER * 4, "whole note"],
  [TICKS_PER_QUARTER * 2, "half note"],
  [TICKS_PER_QUARTER, "quarter note"],
  [TICKS_PER_QUARTER / 2, "eighth note"],
  [TICKS_PER_QUARTER / 4, "sixteenth note"],
  [TICKS_PER_QUARTER / 8, "thirty-second note"],
  [TICKS_PER_QUARTER * 3, "dotted half note"],
  [(TICKS_PER_QUARTER * 3) / 2, "dotted quarter note"],
  [(TICKS_PER_QUARTER * 3) / 4, "dotted eighth note"],
  [TICKS_PER_QUARTER / 3, "eighth-note triplet"],
  [TICKS_PER_QUARTER / 6, "sixteenth-note triplet"],
]
