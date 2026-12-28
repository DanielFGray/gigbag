/**
 * Marks a take's result on the score (docs/design/score-practice.md,
 * "Display"): each written note takes the colour of how it was played, and a
 * missed one an X note head. Colour is the secondary cue, so a missed note also
 * gets a ✕ above its beat, which shows on a tab staff, where there are no note
 * heads.
 */
import { model } from "@coderline/alphatab"
import { scoreOnsets } from "./score-onsets.ts"
import type { OnsetReport, ScoreTakeReport } from "./score-report.ts"

/** The secondary colour of each result on the score. */
export const MARK_COLOURS = { tight: "#15803d", ok: "#b45309", off: "#dc2626", missed: "#6b7280" } as const

export const MISSED_TEXT = "✕"

type Mark = keyof typeof MARK_COLOURS

/** Worst last. A beat a repeat plays twice shows its worse pass. */
const SEVERITY: ReadonlyArray<Mark> = ["tight", "ok", "off", "missed"]

/** A "not heard" legato note gets no mark: it may well have been played. */
const markOf = ({ grade, status }: OnsetReport): Mark | undefined =>
  grade ?? (status === "missed" ? "missed" : undefined)

/**
 * Changes how the notes of `report`'s run look in `score`, and returns the
 * function that puts them back. Draw the score again after either (the
 * player's `redraw`).
 */
export function markTake(score: model.Score, report: ScoreTakeReport): () => void {
  const notes = new Map<model.Note, Mark>()
  scoreOnsets(score, report.run).forEach((onset, i) => {
    const mark = markOf(report.onsets[i]!)
    if (mark === undefined) return
    for (const note of onset.beats.flatMap((beat) => beat.notes)) {
      // A tied note starts nothing, and a voice still ringing under this onset holds pitches it does not start.
      if (note.isTieDestination || !onset.pitches.includes(note.realValueWithoutHarmonic)) continue
      const before = notes.get(note)
      if (before === undefined || SEVERITY.indexOf(mark) > SEVERITY.indexOf(before)) notes.set(note, mark)
    }
  })

  const undo: Array<() => void> = []
  const missed = new Set<model.Beat>()
  for (const [note, mark] of notes) {
    const { style } = note
    undo.push(() => {
      note.style = style
    })
    const colour = model.Color.fromJson(MARK_COLOURS[mark])
    const marked = new model.NoteStyle()
    for (const [element, own] of style?.colors ?? []) marked.colors.set(element, own)
    if (style?.noteHead !== undefined) marked.noteHead = style.noteHead
    if (style?.noteHeadCenterOnStem !== undefined) marked.noteHeadCenterOnStem = style.noteHeadCenterOnStem
    marked.colors.set(model.NoteSubElement.StandardNotationNoteHead, colour)
    marked.colors.set(model.NoteSubElement.GuitarTabFretNumber, colour)
    if (mark === "missed") {
      marked.noteHead = model.MusicFontSymbol.NoteheadXBlack
      missed.add(note.beat)
    }
    note.style = marked
  }
  for (const beat of missed) {
    const { text } = beat
    undo.push(() => {
      beat.text = text
    })
    beat.text = text ? `${MISSED_TEXT} ${text}` : MISSED_TEXT
  }
  return () => undo.forEach((restore) => restore())
}
