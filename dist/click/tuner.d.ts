import { type Parts } from "../player/parts.ts";
import { type LivePitch } from "./live-pitch.ts";
import { type TuningMode } from "./tuning.ts";
export type TunerProps = {
    /** The hook's `pitch`. The tuner reads it itself, so a reading renders only the parts that show it. */
    readonly pitch: LivePitch;
    /** Defaults to guitar. */
    readonly mode?: TuningMode;
    /** Called when the player picks a mode; without it the mode picker is not shown. */
    readonly onMode?: (mode: TuningMode) => void;
    parts?: Parts<"root" | "mode" | "note" | "target" | "cents" | "status" | "meter" | "needle" | "strings" | "string">;
};
/**
 * A tuner for the pitch sounding now: the note name and how many cents it is
 * off, with a needle and the words to tune up or down, never colour alone. In
 * guitar mode it also names the string. In silence it asks for a note.
 */
export declare function Tuner({ pitch, mode, onMode, parts }: TunerProps): import("react").JSX.Element;
