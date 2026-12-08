import { type Parts } from "./parts.ts";
export type SpeedInputProps = {
    speed: number;
    onSpeed: (speed: number) => void;
    parts?: Parts<"root" | "input">;
};
/**
 * The playback speed as a number the player types, such as 0.75. A value inside the speed range applies as soon as
 * it is in the field, so the field's arrows, the arrow keys and the mouse wheel change the speed at once. Other text
 * waits until the field loses focus or Enter is pressed, so a half-typed value is not clamped under the player's
 * fingers. Escape puts back the speed from before the edit.
 */
export declare function SpeedInput({ speed, onSpeed, parts }: SpeedInputProps): import("react").JSX.Element;
