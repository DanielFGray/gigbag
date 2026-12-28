/**
 * The techniques the tab editor toggles on a note: for each, its key, its names,
 * how to tell whether a note has it, and the engine command that sets it. The key
 * map, the toolbar and the editor all read this table.
 */
import { model } from "@coderline/alphatab"
import type { ScoreCommand } from "./change.ts"
import { setBend, setDead, setHammerPull, setHarmonic, setPalmMute, setSlide, setTie, setVibrato } from "./commands.ts"

interface TechniqueRow {
  /** The letter that toggles it. */
  readonly key: string
  readonly name: string
  /** The toolbar button's text. */
  readonly label: string
  /** Why it did not hold on a note, for a technique that needs a second note. */
  readonly needs?: string
  readonly isOn: (note: model.Note) => boolean
  readonly set: (note: model.Note, on: boolean) => ScoreCommand
}

const ROWS = {
  hammer: {
    key: "h",
    name: "Hammer-on or pull-off",
    label: "H/P",
    needs: "A hammer-on or pull-off needs a next note on the same string.",
    isOn: (note) => note.isHammerPullOrigin,
    set: setHammerPull,
  },
  slide: {
    key: "s",
    name: "Slide",
    label: "Slide",
    needs: "A slide needs a next note on the same string.",
    isOn: (note) => note.slideOutType !== model.SlideOutType.None,
    set: setSlide,
  },
  bend: { key: "b", name: "Bend", label: "Bend", isOn: (note) => note.bendType !== model.BendType.None, set: setBend },
  vibrato: {
    key: "v",
    name: "Vibrato",
    label: "Vib",
    isOn: (note) => note.vibrato !== model.VibratoType.None,
    set: setVibrato,
  },
  palmMute: { key: "p", name: "Palm mute", label: "P.M.", isOn: (note) => note.isPalmMute, set: setPalmMute },
  dead: { key: "x", name: "Dead note", label: "X", isOn: (note) => note.isDead, set: setDead },
  tie: {
    key: "l",
    name: "Tie",
    label: "Tie",
    needs: "A tie needs a note before it on the same string.",
    isOn: (note) => note.isTieDestination,
    set: setTie,
  },
  harmonic: {
    key: "n",
    name: "Harmonic",
    label: "Harm",
    isOn: (note) => note.harmonicType !== model.HarmonicType.None,
    set: setHarmonic,
  },
} satisfies Record<string, TechniqueRow>

/** What a technique command toggles on the note under the cursor. */
export type Technique = keyof typeof ROWS

export const TECHNIQUES: Readonly<Record<Technique, TechniqueRow>> = ROWS

/** The techniques in the order the toolbar and the key list show them. */
export const TECHNIQUE_NAMES = Object.keys(ROWS) as ReadonlyArray<Technique>
