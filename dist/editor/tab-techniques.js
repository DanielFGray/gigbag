/**
 * The techniques the tab editor toggles on a note: for each, its key, its names,
 * how to tell whether a note has it, and the engine command that sets it. The key
 * map, the toolbar and the editor all read this table.
 */
import { model } from "@coderline/alphatab";
import { setAccent, setBend, setDead, setGhost, setHammerPull, setHarmonic, setPalmMute, setSlide, setTie, setVibrato, } from "./commands.js";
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
    ghost: { key: "g", name: "Ghost note", label: "Ghost", drums: true, isOn: (note) => note.isGhost, set: setGhost },
    accent: {
        key: "a",
        name: "Accent",
        label: "Accent",
        drums: true,
        isOn: (note) => note.accentuated !== model.AccentuationType.None,
        set: (note, on) => setAccent(note, on ? model.AccentuationType.Normal : model.AccentuationType.None),
    },
};
export const TECHNIQUES = ROWS;
/** The techniques in the order the toolbar and the key list show them. */
export const TECHNIQUE_NAMES = Object.keys(ROWS);
