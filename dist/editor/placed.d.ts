import type { CSSProperties } from "react";
import type { Rect } from "./use-score-surface.ts";
/** An overlay over a rectangle of the drawing, which leaves pointer events to the score. */
export declare const placed: (rect: Rect) => CSSProperties;
