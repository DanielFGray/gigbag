import { type Parts } from "../player/parts.ts";
import type { PitchPoint } from "./pitch.ts";
import { type TuningMode } from "./tuning.ts";
export type TunerProps = {
    /** The latest live pitch, or null before the mic hears one. */
    readonly reading: Pick<PitchPoint, "hz"> | null;
    /** Guitar standard tuning (nearest string) or chromatic (nearest semitone). Defaults to guitar. */
    readonly mode?: TuningMode;
    /** Called when the player picks a mode; without it the mode picker is not shown. */
    readonly onMode?: (mode: TuningMode) => void;
    parts?: Parts<"root" | "mode" | "note" | "target" | "cents" | "status" | "meter" | "needle" | "strings" | "string">;
};
/**
 * A tuner for the live pitch reading: the note name and how many cents it is
 * off, with a needle and the words to tune up or down, never colour alone.
 * Guitar mode targets the nearest string of standard tuning; chromatic mode
 * targets the nearest semitone.
 */
export declare function Tuner({ reading, mode, onMode, parts }: TunerProps): import("react").JSX.Element;
