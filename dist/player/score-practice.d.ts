import type { model } from "@coderline/alphatab";
import type { Envelope } from "../click/envelope.ts";
import { type RecordedTake } from "../click/recording.ts";
import { type BarSpan } from "../charts/score-bars.ts";
import type { ScoreTakeReport } from "../charts/score-report.ts";
import { type TranscribeOptions } from "../charts/take-pitch.ts";
import { type Parts } from "./parts.ts";
import { type TakeResultParts } from "./take-result.tsx";
import type { UseScorePlayer } from "./use-score-player.ts";
export type ScorePracticeParts = TakeResultParts & Parts<"practice" | "listen" | "status" | "notice" | "trace">;
export interface ScorePracticeProps {
    /** The parsed score the player draws: the app passes the same object to `useScorePlayer` as `{ score }`. */
    readonly score: model.Score;
    /** The player under this part. A take uses its drawn track, selection and speed, and marks its score. */
    readonly player: Pick<UseScorePlayer, "state" | "actions">;
    /** The drawn bars, as the app passes them to `useScorePlayer`; a take covers them when nothing is selected. */
    readonly bars?: BarSpan | null;
    /** The `Mic` to listen on; null or missing for the browser's default. */
    readonly micId?: string | null;
    /** Where the pitch worker and its files are served, when not where `gigbag.js/vite` puts them. */
    readonly transcribe?: TranscribeOptions;
    /** A graded take and its audio, for the app to save. */
    readonly onTake?: (report: ScoreTakeReport<Envelope>, recorded: RecordedTake) => void;
    readonly parts?: ScorePracticeParts;
}
/**
 * Practice over the score player: Listen counts in and clicks the selected bars
 * (else the drawn ones, else the whole score) at the score's meter and tempo,
 * hears the player, and shows the graded take. The score keeps the marks of
 * the take until the next one starts.
 */
export declare function ScorePractice({ score, player, bars, micId, transcribe, onTake, parts }: ScorePracticeProps): import("react").JSX.Element;
