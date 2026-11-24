/** The playback position of a player, read apart from its other state (`useScorePlayer` returns it). */
export interface PlayerPosition {
    readonly subscribe: (listener: () => void) => () => void;
    readonly getPositionMs: () => number;
}
/** The position in milliseconds. The component that calls this renders again on each position event. */
export declare function usePositionMs(position: PlayerPosition): number;
/** A position that never moves: for a test, or a seek bar shown before a player exists. */
export declare const fixedPosition: (positionMs: number) => PlayerPosition;
