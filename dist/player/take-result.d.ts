import type { model } from "@coderline/alphatab";
import { type Envelope } from "../click/envelope.ts";
import type { ScoreTakeReport } from "../charts/score-report.ts";
import { type Parts } from "./parts.ts";
import { type TakeViewParts } from "./take-views.tsx";
/** Where the viewer's last choice of view is kept. */
export declare const VIEW_KEY = "gigbag.take-view";
export type TakeResultParts = TakeViewParts & Parts<"root" | "summary" | "work" | "chip" | "views" | "view" | "key" | "bar" | "pick">;
export interface TakeResultProps {
    /** The score the take was played over. */
    readonly score: model.Score;
    /** The take's report: from `ScorePractice`, or one the app saved. */
    readonly report: ScoreTakeReport<Envelope>;
    /** A "Work on" chip was pressed: loop this master bar. Without it the chips are plain text. */
    readonly onBar?: (bar: number) => void;
    readonly parts?: TakeResultParts;
}
/**
 * A take's result: a summary line, the bars to work on, and one of three views
 * of the bars. A long take is costly to draw, so it renders again only when a
 * prop changes: keep `onBar` and `parts` the same between renders.
 */
export declare const TakeResult: import("react").MemoExoticComponent<({ score, report, onBar, parts }: TakeResultProps) => import("react").JSX.Element>;
