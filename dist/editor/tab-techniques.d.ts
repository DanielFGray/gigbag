/**
 * The techniques the tab editor toggles on a note: for each, its key, its names,
 * how to tell whether a note has it, and the engine command that sets it. The key
 * map, the toolbar and the editor all read this table.
 */
import { model } from "@coderline/alphatab";
import type { ScoreCommand } from "./change.ts";
import { setBend, setDead, setGhost, setHammerPull, setHarmonic, setPalmMute, setSlide, setTie, setVibrato } from "./commands.ts";
interface TechniqueRow {
    /** The letter that toggles it. */
    readonly key: string;
    readonly name: string;
    /** The toolbar button's text. */
    readonly label: string;
    /** Why it did not hold on a note, for a technique that needs a second note. */
    readonly needs?: string;
    /** Whether a drum hit can carry it too. */
    readonly drums?: true;
    readonly isOn: (note: model.Note) => boolean;
    readonly set: (note: model.Note, on: boolean) => ScoreCommand;
}
declare const ROWS: {
    hammer: {
        key: string;
        name: string;
        label: string;
        needs: string;
        isOn: (note: model.Note) => boolean;
        set: typeof setHammerPull;
    };
    slide: {
        key: string;
        name: string;
        label: string;
        needs: string;
        isOn: (note: model.Note) => boolean;
        set: typeof setSlide;
    };
    bend: {
        key: string;
        name: string;
        label: string;
        isOn: (note: model.Note) => boolean;
        set: typeof setBend;
    };
    vibrato: {
        key: string;
        name: string;
        label: string;
        isOn: (note: model.Note) => boolean;
        set: typeof setVibrato;
    };
    palmMute: {
        key: string;
        name: string;
        label: string;
        isOn: (note: model.Note) => boolean;
        set: typeof setPalmMute;
    };
    dead: {
        key: string;
        name: string;
        label: string;
        isOn: (note: model.Note) => boolean;
        set: typeof setDead;
    };
    tie: {
        key: string;
        name: string;
        label: string;
        needs: string;
        isOn: (note: model.Note) => boolean;
        set: typeof setTie;
    };
    harmonic: {
        key: string;
        name: string;
        label: string;
        isOn: (note: model.Note) => boolean;
        set: typeof setHarmonic;
    };
    ghost: {
        key: string;
        name: string;
        label: string;
        drums: true;
        isOn: (note: model.Note) => boolean;
        set: typeof setGhost;
    };
    accent: {
        key: string;
        name: string;
        label: string;
        drums: true;
        isOn: (note: model.Note) => boolean;
        set: (note: model.Note, on: boolean) => ScoreCommand;
    };
};
/** What a technique command toggles on the note under the cursor. */
export type Technique = keyof typeof ROWS;
export declare const TECHNIQUES: Readonly<Record<Technique, TechniqueRow>>;
/** The techniques in the order the toolbar and the key list show them. */
export declare const TECHNIQUE_NAMES: ReadonlyArray<Technique>;
export {};
