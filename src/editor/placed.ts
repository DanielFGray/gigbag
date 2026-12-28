import type { CSSProperties } from "react"
import type { Rect } from "./use-score-surface.ts"

/** An overlay over a rectangle of the drawing, which leaves pointer events to the score. */
export const placed = (rect: Rect): CSSProperties => ({
  position: "absolute",
  left: rect.x,
  top: rect.y,
  width: rect.w,
  height: rect.h,
  pointerEvents: "none",
})
