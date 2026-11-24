import { useSyncExternalStore } from "react";
/** The position in milliseconds. The component that calls this renders again on each position event. */
export function usePositionMs(position) {
    return useSyncExternalStore(position.subscribe, position.getPositionMs, () => 0);
}
/** A position that never moves: for a test, or a seek bar shown before a player exists. */
export const fixedPosition = (positionMs) => ({
    subscribe: () => () => { },
    getPositionMs: () => positionMs,
});
