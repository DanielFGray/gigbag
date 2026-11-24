import { useSyncExternalStore } from "react"

/** The playback position of a player, read apart from its other state (`useScorePlayer` returns it). */
export interface PlayerPosition {
  readonly subscribe: (listener: () => void) => () => void
  readonly getPositionMs: () => number
}

/** The position in milliseconds. The component that calls this renders again on each position event. */
export function usePositionMs(position: PlayerPosition): number {
  return useSyncExternalStore(position.subscribe, position.getPositionMs, () => 0)
}

/** A position that never moves: for a test, or a seek bar shown before a player exists. */
export const fixedPosition = (positionMs: number): PlayerPosition => ({
  subscribe: () => () => {},
  getPositionMs: () => positionMs,
})
