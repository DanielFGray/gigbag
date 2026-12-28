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

/**
 * A name for each other piece a file can play, by articulation number. alphaTab's
 * `elementType` is one name for a whole instrument (38, 37 and 91 are all "Snare"),
 * and it does not export the names it has for each.
 */
const OTHER_PIECES: Readonly<Record<number, string>> = {
  29: "Ride 2 choke",
  30: "Reverse cymbal",
  31: "Sticks",
  33: "Metronome",
  34: "Metronome bell",
  36: "Kick 2",
  37: "Side stick",
  39: "Hand clap",
  40: "Electric snare",
  41: "Low floor tom",
  43: "Very low tom",
  50: "High tom",
  52: "China",
  53: "Ride bell",
  54: "Tambourine",
  55: "Splash",
  56: "Cowbell",
  57: "Crash 2",
  58: "Vibraslap",
  59: "Ride 2 edge",
  60: "High bongo",
  61: "Low bongo",
  62: "Conga mute",
  63: "High conga",
  64: "Low conga",
  65: "High timbale",
  66: "Low timbale",
  67: "High agogo",
  68: "Low agogo",
  69: "Cabasa",
  70: "Left maraca",
  71: "High whistle",
  72: "Low whistle",
  73: "Guiro",
  74: "Guiro return",
  75: "Claves",
  76: "High woodblock",
  77: "Low woodblock",
  78: "Cuica mute",
  79: "Cuica",
  80: "Triangle mute",
  81: "Triangle",
  82: "Shaker",
  83: "Jingle bell",
  84: "Bell tree",
  85: "Castanets",
  86: "Surdo",
  87: "Surdo mute",
  91: "Rim shot",
  92: "Half-open hat",
  93: "Ride edge",
  94: "Ride choke",
  95: "Splash choke",
  96: "China choke",
  97: "Crash choke",
  98: "Crash 2 choke",
  99: "Low cowbell",
  100: "Low cowbell tip",
  101: "Cowbell tip",
  102: "High cowbell",
  103: "High cowbell tip",
  104: "High bongo mute",
  105: "High bongo slap",
  106: "Low bongo mute",
  107: "Low bongo slap",
  108: "Low conga slap",
  109: "Low conga mute",
  110: "High conga slap",
  111: "Tambourine return",
  112: "Tambourine roll",
  113: "Tambourine hand",
  114: "Grancassa",
  115: "Piatti",
  116: "Piatti hand",
  117: "Cabasa return",
  118: "Left maraca return",
  119: "Right maraca",
  120: "Right maraca return",
  122: "Shaker return",
  123: "Bell tree return",
  124: "Golpe thumb",
  125: "Golpe finger",
  126: "Ride 2",
  127: "Ride 2 bell",
}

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
          if (!articulation) continue
          pieces.set(id, { name: OTHER_PIECES[id] ?? `${articulation.elementType} ${id}`, articulation })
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
