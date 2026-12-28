import type { TakeBar } from "../charts/take-bars.ts";
import { type Parts } from "./parts.ts";
export type TakeViewParts = Parts<"lane" | "envelope" | "beat" | "pulse" | "written" | "played" | "mark">;
export interface BarViewProps {
    readonly bar: TakeBar;
    /** One large bar, with every note's ms. */
    readonly large?: boolean;
    readonly parts?: TakeViewParts | undefined;
}
/** What each view's shapes mean, in words. */
export declare const LANE_KEY = "\u25CB written \u00B7 \u25CF played (left is early, right is late, in ms) \u00B7 \u2715 missed \u00B7 + extra \u00B7 ? legato not heard \u00B7 \u2506 your pulse";
export declare const ENVELOPE_KEY = "Loudness: dashed above as written, filled below as played";
/**
 * Written notes hollow above, played notes filled below and joined to them:
 * a join leans left when early and right when late. ✕ is a missed note, ? a
 * legato note not heard, + an extra note, and a dashed line the student's pulse.
 */
export declare function OnsetLane({ bar, large, parts }: BarViewProps): import("react").JSX.Element;
/**
 * The loudness the score asks for (above the axis, dashed outline: a pulse at
 * each written onset) mirrored against the loudness the mic heard (below,
 * filled). `levels` are the take's envelope in dBFS.
 */
export declare function EnvelopePair({ bar, large, parts, levels }: BarViewProps & {
    readonly levels: ReadonlyArray<number>;
}): import("react").JSX.Element;
