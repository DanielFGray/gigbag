import { type RefObject } from "react";
import { Settings } from "@coderline/alphatab";
import { type ScorePlayerActions, type ScorePlayerOptions, type ScorePlayerState, type ScoreSource } from "./score-player.ts";
import { type PlayerPosition } from "./position.ts";
export interface UseScorePlayerOptions extends ScorePlayerOptions {
    readonly source: ScoreSource;
    /**
     * Edits alphaTab's settings before the API is built: an app adds its padding, scroll element and
     * hidden elements here. The kit has already set the engine, the player, the asset URLs and the ink (the
     * host's text color). Only the function from the render that builds the API runs.
     *
     * This is the place for `settings.player.scrollElement` when the app scrolls the score inside its own box:
     * alphaTab resolves that setting on its first scroll and keeps the element, so a later change has no effect.
     * An app whose scroll box changes rebuilds the player (a new `key` on the component that calls the hook).
     * A theme change re-applies the ink only; colors set here are not kept over it.
     */
    readonly configure?: (settings: Settings) => void;
}
export interface UseScorePlayer {
    /**
     * Attach to the element alphaTab draws into. The API exists after the first commit. The hook isolates it
     * (`isolation: isolate`), so alphaTab's layers at z-index 1000 stay under the app's panels.
     */
    readonly host: RefObject<HTMLDivElement | null>;
    /**
     * Attach to the element that holds the score and the app's controls, so a shortcut works with focus on any of
     * them. Read once, when the API is built. Unattached, the keys come from the host's parent.
     */
    readonly keyRoot: RefObject<HTMLDivElement | null>;
    /**
     * Attach to the element that covers the top of the view over the score, such as the app's sticky toolbar. While
     * the score plays, the view turns a page when the playing line runs low, and puts that line just below this
     * element. Measured at each scroll, so its height may change. Unattached, the line goes to the top of the view.
     */
    readonly cover: RefObject<HTMLDivElement | null>;
    /**
     * The player's state without the position. It is the same object until a field other than the position changes,
     * so the component that calls the hook does not render again on each position event (about 100 a second while
     * the score plays).
     */
    readonly state: PlayerStateWithoutPosition;
    /** The playback position. Read it with `usePositionMs` in the component that shows it, such as `SeekBar`. */
    readonly position: PlayerPosition;
    readonly actions: ScorePlayerActions;
}
export type PlayerStateWithoutPosition = Omit<ScorePlayerState, "positionMs">;
/**
 * Builds an `AlphaTabApi` on `host`, loads `source` and returns the controller's state and actions.
 * The API is destroyed on unmount and rebuilt when the source changes (compared by the bytes or score object,
 * URL or tex text, so pass the same `Uint8Array` or `Score` across renders). The other options are read when the
 * API is built, except `bars`, which redraws the score without rebuilding, and the callbacks, which are read when
 * they are called. Browser only: it reads `location`.
 *
 * Keys go to the player from `keyRoot`. The host's parent is the default, and it only reaches controls that
 * share that parent: an app whose toolbar sits outside it attaches `keyRoot` to the element holding both.
 * A press on the score focuses the host, so keys reach it after a mouse click too.
 */
export declare function useScorePlayer(options: UseScorePlayerOptions): UseScorePlayer;
