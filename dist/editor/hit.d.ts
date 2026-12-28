/**
 * Hit testing for the editor: what a point of a drawn score means. alphaTab's own `getBeatAtPos`
 * answers with a beat only, so this reads the bounds lookup itself: the staff, the beat's column, the
 * string or line, and the place between beats. An empty string or line is a position like any other.
 */
import type { rendering } from "@coderline/alphatab";
/** A height on a staff, in the units a note is written in. */
export type StaffPosition = 
/** A string of a tablature, numbered as `Note.string`: 1 is the lowest. */
{
    readonly _tag: "String";
    readonly string: number;
}
/**
 * Half line spacings below the top drawn line, negative above it: the steps of
 * `InstrumentArticulation.staffLine`. Even steps are lines, odd steps spaces.
 */
 | {
    readonly _tag: "Step";
    readonly step: number;
};
export interface ScoreHit {
    /** The drawn bar: `bar.bar` in the model, `bar.staffLines` on screen. */
    readonly bar: rendering.BarBounds;
    /** The beat of the voice whose column holds the point, or the nearest one; null when the voice has none here. */
    readonly beat: rendering.BeatBounds | null;
    /** The string or line nearest the point. */
    readonly position: StaffPosition;
    /** The y-coordinate of that string or line. */
    readonly y: number;
    /** The index in the voice's beats that a beat put at the point would take. */
    readonly insertAt: number;
    /** The x-coordinate to draw that insertion cursor at. */
    readonly cursorX: number;
}
/**
 * What the point (`x`, `y`, in the lookup's coordinates) means in one voice; null outside every
 * system. Between two staves of a system it is the staff whose lines are nearer.
 */
export declare function hitScore(lookup: rendering.BoundsLookup, x: number, y: number, voice?: number): ScoreHit | null;
