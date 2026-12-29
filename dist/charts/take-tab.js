/**
 * A take as tab in alphaTex (docs/design/take-rhythm.md, "Tab"): the rhythm
 * `readTake` read, the pitches `onsetPitches` heard, a string and fret for each
 * (`fingering`), and the name of each chord (`nameChord`).
 */
import { Schema } from "effect";
import { model } from "@coderline/alphatab";
import { nameChord } from "./chord-name.js";
import { fingering, Position } from "./fingering.js";
import { writeStaff } from "./take.js";
import { STANDARD_TUNING } from "./voicing.js";
/** What a person corrected on one note of a take. */
export const TakeFix = Schema.Struct({
    /** Its strings and frets, in place of what was heard; empty for a dead note. */
    shape: Schema.optionalKey(Schema.Array(Position)),
    /** Its chord name, or null for none. */
    chord: Schema.optionalKey(Schema.NullOr(Schema.String)),
});
/**
 * Writes a reading as tab. `heard` is `onsetPitches` of the reading's
 * `onsetsMs`, and `tuning` the pitch of each open string of the track, lowest
 * string first. A note with no playable pitch is written as a dead note.
 * `fixes` are a person's corrections, keyed by the note's time in `onsetsMs`.
 */
export function takeTab({ staff, onsetsMs }, heard, tuning = STANDARD_TUNING, fixes = new Map()) {
    if (heard.length !== onsetsMs.length)
        throw new Error(`The take has ${onsetsMs.length} notes, and pitches for ${heard.length}.`);
    if (staff === null)
        return { tex: null, leftOut: [], shapes: [], chords: [] };
    const fixed = onsetsMs.map((ms) => fixes.get(ms));
    const fingered = fingering(heard.map((note) => note?.pitches ?? []), tuning);
    const shapes = fingered.map((shape, i) => fixed[i]?.shape ?? shape);
    const chords = shapes.map((shape, i) => {
        const renamed = fixed[i]?.chord;
        // alphaTex quotes the name.
        if (renamed !== undefined)
            return renamed?.replace(/["\\]/g, "") || null;
        const pitches = fixed[i]?.shape ? shape.map((p) => tuning[p.string] + p.fret) : (heard[i]?.pitches ?? []);
        return nameChord(pitches);
    });
    // alphaTex counts strings from the highest, which is 1.
    const stringOf = (index) => tuning.length - index;
    const openStrings = tuning.toReversed().map((pitch) => model.Tuning.getTextForTuning(pitch, true));
    const tex = writeStaff(staff, {
        header: `\\staff {tabs}\n\\tuning ${openStrings.join(" ")}`,
        note: (i, tied) => {
            const tie = tied ? "{t}" : "";
            const notes = shapes[i].map((p) => `${p.fret}.${stringOf(p.string)}${tie}`);
            if (notes.length === 0)
                return `x.${stringOf(0)}${tie}`;
            return notes.length === 1 ? notes[0] : `(${notes.join(" ")})`;
        },
        soundsMs: (i) => (shapes[i].length === 0 ? undefined : heard[i]?.soundsMs),
        chords,
    });
    const leftOut = heard.flatMap((note, onset) => {
        if (fixed[onset]?.shape)
            return [];
        const played = new Set(shapes[onset].map((p) => tuning[p.string] + p.fret));
        return (note?.pitches ?? []).filter((pitch) => !played.has(pitch)).map((pitch) => ({ onset, pitch }));
    });
    return { tex, leftOut, shapes, chords };
}
