import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react"
import { AlphaTabApi, LayoutMode, PlayerMode, ScrollMode, Settings } from "@coderline/alphatab"
import { pageTurnScrollHandler } from "./follow-scroll.ts"
import { alphaTabAssetUrls } from "../index.ts"
import { createMixer } from "../charts/score-mixer.ts"
import {
  createScorePlayer,
  DEFAULT_TRAINER,
  type ScorePlayer,
  type ScorePlayerActions,
  type ScorePlayerOptions,
  type ScorePlayerState,
  type ScoreSource,
  STANDARD_ONLY,
} from "./score-player.ts"
import { listenForKeys } from "./keyboard.ts"
import { fixedPosition, type PlayerPosition } from "./position.ts"
import { inkFrom, observeInk } from "./ink.ts"

export interface UseScorePlayerOptions extends ScorePlayerOptions {
  readonly source: ScoreSource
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
  readonly configure?: (settings: Settings) => void
}

export interface UseScorePlayer {
  /**
   * Attach to the element alphaTab draws into. The API exists after the first commit. The hook isolates it
   * (`isolation: isolate`), so alphaTab's layers at z-index 1000 stay under the app's panels.
   */
  readonly host: RefObject<HTMLDivElement | null>
  /**
   * Attach to the element that holds the score and the app's controls, so a shortcut works with focus on any of
   * them. Read once, when the API is built. Unattached, the keys come from the host's parent.
   */
  readonly keyRoot: RefObject<HTMLDivElement | null>
  /**
   * Attach to the element that covers the top of the view over the score, such as the app's sticky toolbar. While
   * the score plays, the view turns a page when the playing line runs low, and puts that line just below this
   * element. Measured at each scroll, so its height may change. Unattached, the line goes to the top of the view.
   */
  readonly cover: RefObject<HTMLDivElement | null>
  /**
   * The player's state without the position. It is the same object until a field other than the position changes,
   * so the component that calls the hook does not render again on each position event (about 100 a second while
   * the score plays).
   */
  readonly state: PlayerStateWithoutPosition
  /** The playback position. Read it with `usePositionMs` in the component that shows it, such as `SeekBar`. */
  readonly position: PlayerPosition
  readonly actions: ScorePlayerActions
}

export type PlayerStateWithoutPosition = Omit<ScorePlayerState, "positionMs">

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
export function useScorePlayer(options: UseScorePlayerOptions): UseScorePlayer {
  const host = useRef<HTMLDivElement>(null)
  const keyRoot = useRef<HTMLDivElement>(null)
  const cover = useRef<HTMLDivElement>(null)
  const [player, setPlayer] = useState<ScorePlayer | null>(null)
  const latest = useRef(options)
  latest.current = options
  const { source } = options
  const [kind, identity] = sourceIdentity(source)
  // The bounds, not the object: an equal span from a new object does not redraw.
  const first = options.bars?.first ?? null
  const last = options.bars?.last ?? null

  useEffect(() => {
    const element = host.current
    if (!element) return
    // alphaTab draws its cursors and selection at z-index 1000: keep that inside the host.
    element.style.isolation = "isolate"
    const { configure, source: current, ...initial } = latest.current
    const settings = new Settings()
    const urls = alphaTabAssetUrls()
    settings.core.engine = "svg"
    settings.core.scriptFile = urls.scriptFile
    settings.core.fontDirectory = urls.fontDirectory
    // No audio yet: the cursor and selection work, and the first play switches to the synthesizer.
    settings.player.playerMode = PlayerMode.EnabledExternalMedia
    settings.player.enableCursor = true
    settings.player.soundFont = urls.soundFont
    inkFrom(settings, getComputedStyle(element).color)
    configure?.(settings)
    const api = new AlphaTabApi(element, settings)
    // alphaTab calls a custom handler whatever the scroll mode, so it replaces only the default vertical scrolling.
    if (settings.player.scrollMode !== ScrollMode.Off && settings.display.layoutMode !== LayoutMode.Horizontal) {
      api.customScrollHandler = pageTurnScrollHandler(
        element,
        () => scrollerOf(settings),
        () => cover.current,
      )
    }
    // Getters, so a callback from a later render is the one called: this controller is built once.
    const live: ScorePlayerOptions = {
      ...initial,
      get trackLabel() {
        return latest.current.trackLabel
      },
      get onMixerChange() {
        return latest.current.onMixerChange
      },
      get onZoomChange() {
        return latest.current.onZoomChange
      },
      get onNotationChange() {
        return latest.current.onNotationChange
      },
      get onPracticeTime() {
        return latest.current.onPracticeTime
      },
      get onSelectionChange() {
        return latest.current.onSelectionChange
      },
      get selectByTap() {
        return latest.current.selectByTap
      },
    }
    const created = createScorePlayer(api, live)
    setPlayer(created)
    created.load(current)
    // The ink follows the text color around the host: a theme toggle on the root element redraws the score in it.
    const stopTheme = observeInk(element, (color) => {
      inkFrom(api.settings, color)
      api.updateSettings()
      if (created.getState().status === "ready") api.render()
    })
    // The host takes focus so the keys reach it. The listener sits on the key root, or on the host's parent
    // when the app names none.
    if (!element.hasAttribute("tabindex")) element.tabIndex = 0
    // A click on the drawn score does not focus it: alphaTab's surface prevents the default on the mouse
    // press (seek-to-click), so the browser never moves focus to the host. Take the press as the intent to
    // use the score, and focus the host on it, without scrolling.
    const focusOnPress = () => element.focus({ preventScroll: true })
    element.addEventListener("pointerdown", focusOnPress)
    const stopKeys = listenForKeys(keyRoot.current ?? element.parentElement ?? element, (event) =>
      created.handleKey(event),
    )
    element.addEventListener("click", created.tap)
    return () => {
      element.removeEventListener("pointerdown", focusOnPress)
      element.removeEventListener("click", created.tap)
      stopKeys()
      stopTheme()
      created.dispose()
      api.destroy()
      setPlayer(null)
    }
  }, [kind, identity])

  // A change of the drawn bars redraws the score; it does not rebuild the player. The first run finds the bars
  // the controller was built with, and does nothing.
  useEffect(() => {
    player?.setBars(first === null || last === null ? null : { first, last })
  }, [player, first, last])

  const { getState, position } = useMemo(() => readers(player), [player])
  const state = useSyncExternalStore(position.subscribe, getState, () => INITIAL_STATE)
  return { host, keyRoot, cover, state, position, actions: player ?? INERT_ACTIONS }
}

/** The element `settings.player.scrollElement` names, or null when the page itself scrolls. */
function scrollerOf(settings: Settings): HTMLElement | null {
  const named = settings.player.scrollElement
  const element = typeof named === "string" ? document.querySelector(named) : named
  if (!(element instanceof HTMLElement)) return null
  return element === document.documentElement || element === document.body ? null : element
}

/**
 * Splits one player's store into the state without the position and the position. The core store makes a new state
 * object for every change; `getState` keeps its last object while only the position changed, and
 * `useSyncExternalStore` skips a render when the snapshot is the same object.
 */
function readers(player: ScorePlayer | null): {
  readonly getState: () => PlayerStateWithoutPosition
  readonly position: PlayerPosition
} {
  if (player === null) return { getState: () => INITIAL_STATE, position: NO_POSITION }
  let read: ScorePlayerState | null = null
  let last: PlayerStateWithoutPosition = INITIAL_STATE
  return {
    getState: () => {
      const current = player.getState()
      if (current === read) return last
      read = current
      const { positionMs: _, ...next } = current
      if (!sameFields(last, next)) last = next
      return last
    },
    position: { subscribe: player.subscribe, getPositionMs: () => player.getState().positionMs },
  }
}

/** True when both objects hold the same keys with identical values: the core store replaces only the fields that change. */
function sameFields<T extends object>(a: T, b: T): boolean {
  const keys = Object.keys(a) as Array<keyof T>
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key])
}

function sourceIdentity(source: ScoreSource): readonly [string, unknown] {
  if ("bytes" in source) return ["bytes", source.bytes]
  if ("url" in source) return ["url", source.url]
  if ("score" in source) return ["score", source.score]
  return ["tex", source.tex]
}

const INITIAL_STATE: PlayerStateWithoutPosition = {
  status: "loading",
  error: null,
  rendered: false,
  drawn: false,
  sound: "off",
  playing: false,
  endMs: 0,
  metronome: false,
  countIn: false,
  speed: 1,
  tempo: null,
  trainer: DEFAULT_TRAINER,
  tracks: [],
  track: null,
  mixer: createMixer([]),
  zoom: 1,
  notation: STANDARD_ONLY,
  selection: null,
}

const NO_POSITION = fixedPosition(0)

const noop = () => {}

/** Stands in until the API exists, so a control can call an action on the first render. */
const INERT_ACTIONS: ScorePlayerActions = {
  play: noop,
  pause: noop,
  playPause: noop,
  stop: noop,
  seek: noop,
  setMetronome: noop,
  setCountIn: noop,
  setSpeed: noop,
  setLoop: noop,
  setLoopCount: noop,
  setStepMode: noop,
  setStepValue: noop,
  setTrack: noop,
  setMasterVolume: noop,
  setTrackVolume: noop,
  setSolo: noop,
  setMute: noop,
  setZoom: noop,
  setNotation: noop,
  redraw: noop,
  clearSelection: noop,
  selectBars: noop,
  tap: noop,
  handleKey: () => false,
}
