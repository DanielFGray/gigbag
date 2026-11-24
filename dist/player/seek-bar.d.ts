import { type Parts } from "./parts.ts";
import { type PlayerPosition } from "./position.ts";
export type SeekBarProps = {
    /** The hook's `position`. The seek bar reads it itself, so a position event renders only the seek bar. */
    position: PlayerPosition;
    endMs: number;
    disabled?: boolean;
    onSeek: (ms: number) => void;
    parts?: Parts<"root" | "time" | "range">;
};
/**
 * The elapsed and total time with a range input to seek. With no length
 * (`endMs` 0) the range is inert, so a score not yet loaded cannot be seeked.
 */
export declare function SeekBar({ position, endMs, disabled, onSeek, parts }: SeekBarProps): import("react").JSX.Element;
