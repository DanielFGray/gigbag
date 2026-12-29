import { model, type Settings } from "@coderline/alphatab";
import { type TranscribeOptions } from "../charts/take-pitch.ts";
import { type Parts } from "../player/parts.ts";
import { type BarCopy } from "./commands.ts";
import { type KeptTake, type ReviewState } from "./take-store.ts";
export type TakeReviewSlot = "review" | "review-bar" | "review-button" | "review-status" | "review-flags" | "review-audio" | "review-draft" | "review-score" | "review-note" | "playing" | "selected" | "unsure";
export interface TakeReviewProps {
    readonly take: KeptTake;
    readonly onReview: (change: Partial<ReviewState>) => void;
    /** The stringed staff the take was played for. */
    readonly staff: model.Staff;
    readonly transcribe?: TranscribeOptions;
    /** Writes a bar of the draft over the score's bar at `bar`. */
    readonly onAccept: (bar: number, copy: BarCopy) => void;
    /** Records the bars again; without it no button offers to. */
    readonly onRecordAgain?: (() => void) | undefined;
    /** Puts the review away and keeps the take. */
    readonly onClose: () => void;
    /** Removes the take and its audio. */
    readonly onDelete: () => void;
    readonly configure?: ((settings: Settings) => void) | undefined;
    readonly parts?: Parts<TakeReviewSlot> | undefined;
}
export declare function TakeReview(props: TakeReviewProps): import("react").JSX.Element;
