/** An overlay over a rectangle of the drawing, which leaves pointer events to the score. */
export const placed = (rect) => ({
    position: "absolute",
    left: rect.x,
    top: rect.y,
    width: rect.w,
    height: rect.h,
    pointerEvents: "none",
});
