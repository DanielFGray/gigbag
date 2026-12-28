/**
 * The rows entry works over: the strings of a tab staff, or the pieces of a drum
 * staff. A row is where a note can be put on a beat, so one cursor and one set of
 * edits serve both. Rows count from 1 at the top.
 */
import { importer, model, Settings } from "@coderline/alphatab"

export type Row =
  /** `string` counts as alphaTab's model does: 1 is the lowest. */
  | { readonly _tag: "String"; readonly name: string; readonly string: number }
  | { readonly _tag: "Piece"; readonly name: string; readonly articulation: model.InstrumentArticulation }

/** The pieces a drum staff always offers: the name shown, and the name alphaTex reads. */
const KIT = [
  ["Crash", "crashhighhit"],
  ["Ride", "ridemiddle"],
  ["Hi-hat", "hihatclosed"],
  ["Open hat", "hihatopen"],
  ["Tom 1", "hightomhit"],
  ["Tom 2", "midtomhit"],
  ["Snare", "snarehit"],
  ["Floor tom", "lowtomhit"],
  ["Kick", "kickhit"],
  ["Hat pedal", "pedalhihathit"],
] as const

/** alphaTab does not export its articulation table, so it is read from a text that names each piece of the kit. */
function kit(): ReadonlyArray<{ readonly name: string; readonly articulation: model.InstrumentArticulation }> {
  return (loaded ??= KIT.map(([name, tex]) => {
    const score = importer.ScoreLoader.loadAlphaTex(
      `\\track "Drums" \\instrument percussion \\articulation defaults ${tex}.4 |`,
      new Settings(),
    )
    return { name, articulation: score.tracks[0]!.percussionArticulations[0]! }
  }))
}
let loaded: ReturnType<typeof kit> | undefined

/** The articulation a drum note plays: one of its track's list, or else a Guitar Pro 7 id. */
export function articulationOf(note: model.Note): number {
  const listed = note.beat.voice.bar.staff.track.percussionArticulations[note.percussionArticulation]
  return listed?.id ?? note.percussionArticulation
}

/**
 * The rows of a staff. A drum staff has the kit, and each other piece the staff
 * already plays, so that every note on it is on a row; they run down the staff.
 */
export function rowsOf(staff: model.Staff): ReadonlyArray<Row> {
  if (!staff.isPercussion) {
    return staff.tuning.map((pitch, i) => ({
      _tag: "String",
      name: model.Tuning.getTextForTuning(pitch, true),
      string: staff.tuning.length - i,
    }))
  }
  const pieces = new Map(kit().map((piece) => [piece.articulation.id, piece]))
  for (const bar of staff.bars) {
    for (const voice of bar.voices) {
      for (const beat of voice.beats) {
        for (const note of beat.notes) {
          const id = articulationOf(note)
          if (pieces.has(id)) continue
          const articulation = staff.track.percussionArticulations[note.percussionArticulation]
          if (articulation) pieces.set(id, { name: articulation.elementType, articulation })
        }
      }
    }
  }
  return [...pieces.values()]
    .sort((a, b) => a.articulation.staffLine - b.articulation.staffLine)
    .map(({ name, articulation }) => ({ _tag: "Piece", name, articulation }))
}

/** Whether a note is on a row. */
export function isOnRow(note: model.Note, row: Row): boolean {
  return row._tag === "String" ? note.string === row.string : articulationOf(note) === row.articulation.id
}
