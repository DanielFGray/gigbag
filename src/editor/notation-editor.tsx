/**
 * The touch and mouse editor for one tab or drum track of a score. It edits the
 * score object it is given, in place; the app saves it with `saveScore`
 * (`score-io.ts`) or an alphaTab exporter.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react"
import { Effect, Fiber, Option, Stream } from "effect"
import { StaveProfile, type model, type Settings } from "@coderline/alphatab"
import type { BarSpan } from "../charts/score-bars.ts"
import { scoreClicks } from "../charts/score-onsets.ts"
import type { TranscribeOptions } from "../charts/take-pitch.ts"
import { clickTrack } from "../click/engine.ts"
import { TakeRecorder } from "../click/recording.ts"
import { partProps, type Parts } from "../player/parts.ts"
import { EntryPad, type EntryPadSlot, type PadPlacement } from "./entry-pad.tsx"
import { entryStaff, EntrySession, type EntryAction, type Slot } from "./entry-session.ts"
import { barWarning, describe, hintFor } from "./entry-words.ts"
import { placed } from "./placed.ts"
import { actionForKey } from "./tab-keys.ts"
import { TakeReview, type TakeReviewSlot } from "./take-review.tsx"
import {
  dropTake,
  type EditorTake,
  type KeptTake,
  type ReviewState,
  keepReview,
  keepTake,
  keptTake,
  newTake,
} from "./take-store.ts"
import { useScoreSurface, type SlotBox } from "./use-score-surface.ts"

export type { EditorTake, PadPlacement }

export type NotationEditorSlot =
  | EntryPadSlot
  | TakeReviewSlot
  | "root"
  | "toolbar"
  | "button"
  | "frame"
  | "score"
  | "column"
  | "bar-selection"
  | "cursor"
  | "target"
  | "status"
  | "warnings"
  | "hint"

/** One change to the score, as the app hears of it. */
export interface ScoreEdit {
  /** Where the pad was when the change was made. */
  readonly placement: PadPlacement
  /** The score, changed in place. */
  readonly score: model.Score
}

/** Review of recorded takes in the editor. */
export interface TakeOptions {
  /**
   * The key the take under review is kept under in this browser (IndexedDB), one per score: its audio stays there
   * until it is deleted or the next take replaces it, and is shown again after a reload.
   */
  readonly storeKey: string
  /** A take just recorded: a new object opens its review. */
  readonly recorded?: EditorTake | null
  /** Records `bars` again; the app then passes the new take as `recorded`. Without it the editor records them itself. */
  readonly onRecordAgain?: (bars: BarSpan) => void
  /** Where the pitch worker and its files are served, when not where `gigbag.js/vite` puts them. */
  readonly transcribe?: TranscribeOptions
}

export interface NotationEditorProps {
  /** The score to edit, in place. Another object, or another track, starts the editor again. */
  score: model.Score
  /** The track to edit, as an index into the score's tracks. Only that track is drawn. */
  track?: number
  /**
   * Shows a recorded take of a part with strings for review: its draft beside its audio, to correct and accept
   * into the score bar by bar. Undo takes an accepted bar back.
   */
  takes?: TakeOptions
  /** Called after each change, undo and redo included. */
  onEdit?: (edit: ScoreEdit) => void
  /** Where the pad starts; its dock button moves it. */
  defaultPlacement?: PadPlacement
  /** Edits alphaTab's settings before the API is built. */
  configure?: (settings: Settings) => void
  /** The accessible name of the score area. */
  label?: string
  parts?: Parts<NotationEditorSlot>
}

/** A press this far from where it started is a drag, not a tap. */
const DRAG_SLOP = 8

/**
 * Tap a slot to put the cursor there, and write with the pad: frets or drum pieces, rests, note values, ties,
 * ghost notes, accents and dynamics. The pad floats by the note, under the bar where there is no room beside it,
 * or docks under the score. Drag a placed note to another beat or string (a drum hit to another beat). The keys of
 * `TabEditor` work too. The staff is drawn as the file shows it, plus tab for a part with strings. alphaTab draws
 * accents on standard notation only, so on a tab-only staff the status line is what names them. Browser only.
 *
 * Only the first voice of a bar is edited. A note in a second voice is drawn, but the cursor does not find it: a
 * drum hit there reads as not hit, and its piece writes another in the first voice.
 *
 * A track with no tab or drum staff shows a line saying so, and is never changed.
 *
 * The kit sets only the layout the pad and the overlays need; each part carries `data-part`. The pad docks with
 * `position: sticky`, so it stays at the bottom of the window while the editor fills it.
 */
export function NotationEditor(props: NotationEditorProps) {
  const track = props.track ?? 0
  // Where the pad is belongs to the person, so it stays as it is through another score or track.
  const [placement, setPlacement] = useState(props.defaultPlacement ?? "note")
  const kept = useKeptTake(props.takes, track)
  const staff = entryStaff(props.score, track)
  if (staff === null) return <p {...partProps(props.parts, "status")}>This track has no tab or drum staff.</p>
  return (
    <NotationEditorBody
      // A new score or track is a new session, cursor and history.
      key={`${scoreKey(props.score)}:${track}`}
      {...props}
      kept={kept}
      placement={placement}
      onPlacement={setPlacement}
    />
  )
}

const keys = new WeakMap<model.Score, number>()
let lastKey = 0
function scoreKey(score: model.Score): number {
  const known = keys.get(score)
  if (known !== undefined) return known
  keys.set(score, ++lastKey)
  return lastKey
}

/** The key each take the app passes was first kept under, including takes since deleted or replaced. */
const owners = new WeakMap<EditorTake, string>()

/**
 * The take to review on this track: the one the app just recorded, which is then kept in the browser, else the one
 * kept there before. `problem` says why the browser could not keep or read it.
 */
function useKeptTake(takes: TakeOptions | undefined, track: number) {
  type Held = { key: string | undefined; take: KeptTake | null }
  const [held, setHeld] = useState<Held | null>(null)
  const heldRef = useRef<Held | null>(null)
  const hold = (key: string | undefined, take: KeptTake | null) => {
    const next = { key, take }
    heldRef.current = next
    setHeld(next)
  }
  const [problem, setProblem] = useState<string | null>(null)
  const storeKey = takes?.storeKey
  const recorded = takes?.recorded
  // A take belongs to the score it was recorded on: under another key it is not the app's new take.
  const given = recorded && (owners.get(recorded) ?? storeKey) === storeKey ? recorded : null

  useEffect(() => {
    if (storeKey === undefined) return hold(undefined, null)
    // Read here and not in the dependencies: deleting must not start a read that could overtake the delete.
    const fresh = given && !owners.has(given) ? newTake(given) : null
    if (!fresh && heldRef.current?.key === storeKey) return
    setProblem(null)
    if (given && fresh) {
      owners.set(given, storeKey)
      hold(storeKey, fresh)
    }
    const work = fresh
      ? keepTake(storeKey, fresh).pipe(
          Effect.asVoid,
          Effect.tapError(() =>
            Effect.sync(() =>
              setProblem("This browser could not keep the take's audio, so it is lost when the page closes."),
            ),
          ),
        )
      : keptTake(storeKey).pipe(
          Effect.tap((kept) => Effect.sync(() => hold(storeKey, Option.getOrNull(kept)))),
          Effect.tapError(() => Effect.sync(() => setProblem("A take kept in this browser could not be read."))),
        )
    const fiber = Effect.runFork(work.pipe(Effect.tapError((error) => Effect.logWarning("The take store", error))))
    if (!fresh) return () => void Effect.runFork(Fiber.interrupt(fiber))
  }, [storeKey, given])

  const save = (take: EditorTake) => {
    if (storeKey === undefined) return
    const fresh = newTake(take)
    owners.set(take, storeKey)
    hold(storeKey, fresh)
    setProblem(null)
    Effect.runFork(
      keepTake(storeKey, fresh).pipe(
        Effect.asVoid,
        Effect.tapError(() =>
          Effect.sync(() =>
            setProblem("This browser could not keep the take's audio, so it is lost when the page closes."),
          ),
        ),
        Effect.tapError((error) => Effect.logWarning("The take store", error)),
      ),
    )
  }
  const remove = (take: KeptTake) => {
    hold(storeKey, null)
    setProblem(null)
    if (storeKey !== undefined)
      Effect.runFork(
        dropTake(storeKey, take.id).pipe(
          Effect.tapError(() => Effect.sync(() => setProblem("The browser could not delete the take's audio."))),
        ),
      )
  }
  const updateReview = (take: KeptTake, change: Partial<ReviewState>) => {
    const current = heldRef.current?.take
    if (current?.id !== take.id || storeKey === undefined || heldRef.current?.key !== storeKey) return
    hold(storeKey, { ...current, review: { ...current.review, ...change } })
    Effect.runFork(
      keepReview(storeKey, take.id, change).pipe(
        Effect.tap((kept) =>
          Effect.sync(() => {
            if (!kept)
              setProblem(
                "This take is not kept in this browser, so its corrections are lost when the page closes. It may have been deleted or recorded again in another tab.",
              )
          }),
        ),
        Effect.tapError(() => Effect.sync(() => setProblem("This browser could not keep the take's corrections."))),
      ),
    )
  }
  return {
    take: held?.key === storeKey && held?.take?.track === track ? held.take : null,
    problem,
    save,
    remove,
    updateReview,
  }
}

interface Press {
  readonly pointerId: number
  readonly x: number
  readonly y: number
  /** The note pressed, when there is one to drag. */
  readonly note: Slot | null
  dragging: boolean
}

function NotationEditorBody({
  score,
  track = 0,
  takes,
  onEdit,
  configure,
  label = "Notation editor",
  parts,
  placement,
  onPlacement,
  kept,
}: NotationEditorProps & {
  placement: PadPlacement
  onPlacement: (placement: PadPlacement) => void
  kept: ReturnType<typeof useKeptTake>
}) {
  const host = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const pad = useRef<HTMLDivElement>(null)
  const mark = useRef<HTMLDivElement>(null)
  const press = useRef<Press | null>(null)
  const [session] = useState(() => new EntrySession(score, track))
  /** The session changes in place: this counts the actions taken, and `edits` those that changed the score. */
  const [actions, setActions] = useState(0)
  const [edits, setEdits] = useState(0)
  const [hint, setHint] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [box, setBox] = useState<SlotBox | null>(null)
  const [barSelection, setBarSelection] = useState<BarSpan | null>(null)
  const [barBoxes, setBarBoxes] = useState<ReadonlyArray<{ readonly bar: number; readonly box: SlotBox["bar"] }>>([])
  const [click, setClick] = useState<number | null>(null)
  const [recordProblem, setRecordProblem] = useState<string | null>(null)
  const recordingRef = useRef<{ readonly stop: (keep: boolean) => Promise<void> } | null>(null)
  const [target, setTarget] = useState<{ readonly slot: Slot; readonly box: SlotBox } | null>(null)
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null)
  const surface = useScoreSurface({
    host,
    frame,
    score,
    track,
    rows: session.rows,
    edits,
    configure: (settings) => {
      // The staff is drawn as the file shows it, and a part with strings always has its tab.
      const staff = entryStaff(score, track)!
      if (staff.isStringed && !staff.showTablature) settings.display.staveProfile = StaveProfile.ScoreTab
      settings.display.padding = [10, 10]
      configure?.(settings)
    },
  })

  const { take, problem, save, remove, updateReview } = kept
  /** The id of the take whose review is closed. */
  const [closed, setClosed] = useState<string | null>(null)
  const staff = entryStaff(score, track)!
  const canRecord = takes !== undefined && staff.isStringed
  const reviewable = take !== null && staff.isStringed

  const lastBar = score.masterBars.length - 1
  const selectedBars: BarSpan | null =
    barSelection === null
      ? null
      : {
          first: Math.min(barSelection.first, lastBar),
          last: Math.min(Math.max(barSelection.first, barSelection.last), lastBar),
        }

  const record = (bars: BarSpan) => {
    if (recordingRef.current !== null) return
    const clicks = scoreClicks(score, { track, bars, speed: 1 })
    if (clicks === undefined) return setRecordProblem("These bars never play.")
    const recorder = new TakeRecorder()
    let stopping = false
    const handle = {
      stop: async (keep: boolean) => {
        if (stopping) return
        stopping = true
        try {
          await Effect.runPromise(Fiber.interrupt(fiber))
        } finally {
          if (recordingRef.current === handle) recordingRef.current = null
        }
        if (!keep) return
        setClick(null)
        const recorded = recorder.finish(clicks)
        if (recorded === null) setRecordProblem(recorder.take.failure ?? "Nothing was recorded. Wait for the count-in.")
        else {
          setClosed(null)
          save({ recorded, track, bars })
        }
      },
    }
    const fiber = Effect.runFork(
      Stream.runForEach(clickTrack({ clicks, listen: true }), (event) =>
        Effect.sync(() => {
          recorder.hear(event)
          if (event._tag === "Beat") {
            setClick(event.beat + 1)
          } else if (event._tag === "Failed" && recordingRef.current === handle) {
            recordingRef.current = null
            setClick(null)
            setRecordProblem(event.reason)
          }
        }),
      ),
    )
    recordingRef.current = handle
    setClick(0)
    setRecordProblem(null)
  }
  useEffect(() => () => void recordingRef.current?.stop(false), [])

  const onRecordAgain = takes?.onRecordAgain ?? (canRecord ? record : undefined)

  const act = (action: EntryAction) => {
    const before = session.position()
    const changed = session.apply(action)
    setActions((count) => count + 1)
    setHint(changed ? null : hintFor(before, action))
    if (!changed) return
    setEdits((count) => count + 1)
    onEdit?.({ placement, score })
  }

  const { cursor } = session
  const selFirst = selectedBars?.first ?? null
  const selLast = selectedBars?.last ?? null
  useEffect(() => {
    setBox(surface.boxOf(cursor))
  }, [surface.renders, cursor, actions])

  useEffect(() => {
    if (selFirst === null || selLast === null) {
      setBarBoxes([])
      return
    }
    const next: Array<{ readonly bar: number; readonly box: SlotBox["bar"] }> = []
    for (let bar = selFirst; bar <= selLast; bar++) {
      const drawn = surface.boxOf({ bar, beat: 0, row: 1 })
      if (drawn !== null) next.push({ bar, box: drawn.bar })
    }
    setBarBoxes(next)
  }, [surface.renders, selFirst, selLast])

  const floating = placement === "note" && open && box !== null
  // Beside the note where the pad fits, else under its bar. Measured, as the app styles the pad.
  useLayoutEffect(() => {
    const element = pad.current
    const outer = frame.current
    if (!floating || !element || !outer || !box) return setSpot(null)
    const width = element.offsetWidth
    const room = outer.clientWidth
    const right = box.cell.x + box.cell.w + 8
    const left = box.cell.x - 8 - width
    const beside = right + width <= room ? right : left >= 0 ? left : null
    setSpot(
      beside === null
        ? {
            left: Math.min(Math.max(0, box.cell.x + box.cell.w / 2 - width / 2), Math.max(0, room - width)),
            top: box.bar.y + box.bar.h + 8,
          }
        : { left: beside, top: Math.max(0, box.cell.y - 40) },
    )
  }, [floating, box])

  // The page follows the cursor, so that neither the docked pad nor the window's edge hides what is being edited.
  useEffect(() => {
    const element = floating ? pad.current : mark.current
    if (actions === 0 || !element) return
    if (!floating)
      element.style.scrollMarginBottom = `${placement === "dock" ? (pad.current?.offsetHeight ?? 0) + 8 : 0}px`
    // A block body: newer browsers return a promise here, which React would take for a cleanup.
    element.scrollIntoView({ block: "nearest" })
  }, [box?.cell.x, box?.cell.y, placement, spot])

  // A press on a placed note starts a drag, so the page must not scroll under it. React's touch listeners cannot say so.
  const slotAt = useRef(surface.slotAt)
  slotAt.current = surface.slotAt
  useEffect(() => {
    const element = frame.current
    if (!element) return
    const hold = (event: TouchEvent) => {
      if (!(event.target instanceof Node) || !host.current?.contains(event.target)) return
      const touch = event.touches[0]!
      const at = slotAt.current(touch.clientX, touch.clientY)
      if (at?.row !== undefined && session.hasNote({ ...at, row: at.row })) event.preventDefault()
    }
    element.addEventListener("touchstart", hold, { passive: false })
    return () => element.removeEventListener("touchstart", hold)
  }, [session])

  const onScore = (event: PointerEvent) => event.target instanceof Node && host.current?.contains(event.target)

  const pointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary || !onScore(event)) return
    const at = surface.slotAt(event.clientX, event.clientY)
    const note = at?.row !== undefined && session.hasNote({ ...at, row: at.row }) ? { ...at, row: at.row } : null
    press.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, note, dragging: false }
  }

  /** Where a drag would drop: a drum hit keeps its piece, as drum lines are too close for a finger. */
  const dropAt = (from: Slot, x: number, y: number): Slot | null => {
    const at = surface.slotAt(x, y)
    if (!at) return null
    return { bar: at.bar, beat: at.beat, row: session.drums ? from.row : (at.row ?? from.row) }
  }

  const pointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const held = press.current
    if (!held || held.pointerId !== event.pointerId || !held.note) return
    if (!held.dragging) {
      if (Math.hypot(event.clientX - held.x, event.clientY - held.y) < DRAG_SLOP) return
      held.dragging = true
      event.currentTarget.setPointerCapture(event.pointerId)
      act({ type: "select", ...held.note })
      setOpen(false)
    }
    const slot = dropAt(held.note, event.clientX, event.clientY)
    const drawn = slot && surface.boxOf(slot)
    setTarget(slot && drawn ? { slot, box: drawn } : null)
  }

  const pointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const held = press.current
    if (!held || held.pointerId !== event.pointerId) return
    press.current = null
    setTarget(null)
    // alphaTab cancels the press on its surface, and with it the browser's own move of focus to the editor.
    frame.current?.focus({ preventScroll: true })
    if (held.dragging && held.note) {
      const slot = dropAt(held.note, event.clientX, event.clientY)
      if (slot) act({ type: "moveNote", to: slot })
      return
    }
    // A press that wandered without a note to drag was a swipe or a stray, not a tap.
    if (Math.hypot(event.clientX - held.x, event.clientY - held.y) >= DRAG_SLOP) return
    const at = surface.slotAt(event.clientX, event.clientY)
    if (!at) return setOpen(false)
    act({ type: "select", bar: at.bar, beat: at.beat, row: at.row ?? cursor.row })
    setOpen(true)
  }

  const cancel = () => {
    press.current = null
    setTarget(null)
  }

  const position = session.position()
  const offLength = session.barsOffLength()

  const tool = (name: string, action: EntryAction, children: ReactNode, disabled = false) => (
    <button
      {...partProps(parts, "button")}
      type="button"
      title={name}
      aria-label={name}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => act(action)}
    >
      {children}
    </button>
  )

  const docked: CSSProperties = { position: "sticky", bottom: 0, zIndex: 1, background: "Canvas" }
  const floated: CSSProperties = {
    position: "absolute",
    width: "min(280px, 100%)",
    zIndex: 1,
    background: "Canvas",
    left: spot?.left ?? 0,
    top: spot?.top ?? 0,
    // Measured before it is shown where it goes.
    visibility: spot ? "visible" : "hidden",
  }
  const entryPad = (style: CSSProperties) => (
    <EntryPad
      placement={placement}
      drums={session.drums}
      rows={session.rows}
      position={position}
      act={act}
      onPlacement={(next) => {
        onPlacement(next)
        setOpen(true)
        frame.current?.focus({ preventScroll: true })
      }}
      onClose={() => setOpen(false)}
      style={style}
      padRef={pad}
      parts={parts}
    />
  )

  const recordBars: BarSpan = selectedBars ?? { first: cursor.bar, last: cursor.bar }
  const barRangeLabel =
    recordBars.first === recordBars.last
      ? `bar ${recordBars.first + 1}`
      : `bars ${recordBars.first + 1}–${recordBars.last + 1}`

  return (
    <div {...partProps(parts, "root")}>
      <div {...partProps(parts, "toolbar")} role="toolbar" aria-label="Score tools">
        {tool("Undo", { type: "undo" }, "Undo")}
        {tool("Redo", { type: "redo" }, "Redo")}
        {tool("Add a bar", { type: "insertBar" }, "+ Bar")}
        {tool("Delete the bar", { type: "deleteBar" }, "− Bar")}
        {tool("Copy the bar", { type: "copyBar" }, "Copy bar")}
        {tool("Paste the bar", { type: "pasteBar" }, "Paste bar", !position.canPaste)}
        {canRecord ? (
          <>
            <button
              {...partProps(parts, "button")}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() =>
                setBarSelection({
                  first: cursor.bar,
                  last: selectedBars === null ? cursor.bar : Math.max(cursor.bar, selectedBars.last),
                })
              }
            >
              Start bar
            </button>
            <button
              {...partProps(parts, "button")}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() =>
                setBarSelection({
                  first: selectedBars === null ? cursor.bar : Math.min(selectedBars.first, cursor.bar),
                  last: cursor.bar,
                })
              }
            >
              End bar
            </button>
            {selectedBars === null ? null : (
              <button
                {...partProps(parts, "button")}
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setBarSelection(null)}
              >
                Clear bars
              </button>
            )}
            <button
              {...partProps(parts, "button")}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => (recordingRef.current ? void recordingRef.current.stop(true) : record(recordBars))}
            >
              {click !== null ? "Stop recording" : `Record ${barRangeLabel}`}
            </button>
          </>
        ) : null}
        {reviewable && closed === take.id ? (
          <button {...partProps(parts, "button")} type="button" onClick={() => setClosed(null)}>
            Review take
          </button>
        ) : null}
      </div>
      <p {...partProps(parts, "status")} aria-live="polite">
        {describe(position, session.drums)}
      </p>
      {click === null ? null : (
        <p {...partProps(parts, "hint")} role="status">
          {`Recording, click ${click}`}
        </p>
      )}
      {recordProblem === null ? null : (
        <p {...partProps(parts, "hint")} role="alert">
          {recordProblem}
        </p>
      )}
      {hint === null ? null : (
        <p {...partProps(parts, "hint")} role="status">
          {hint}
        </p>
      )}
      {offLength.length === 0 ? null : (
        <ul {...partProps(parts, "warnings")}>
          {offLength.map((length) => (
            <li key={length.bar}>{barWarning(length)}</li>
          ))}
        </ul>
      )}
      {problem === null ? null : (
        <p {...partProps(parts, "hint")} role="alert">
          {problem}
        </p>
      )}
      {reviewable && closed !== take.id ? (
        <TakeReview
          // Another take starts the review again.
          key={take.id}
          take={take}
          onReview={(change) => updateReview(take, change)}
          staff={entryStaff(score, track)!}
          {...(takes?.transcribe ? { transcribe: takes.transcribe } : {})}
          onAccept={(bar, copy) => act({ type: "writeBar", bar, copy })}
          onRecordAgain={onRecordAgain && (() => onRecordAgain(take.bars))}
          onClose={() => setClosed(take.id)}
          onDelete={() => remove(take)}
          configure={configure}
          parts={parts}
        />
      ) : null}
      <div
        {...partProps(parts, "frame")}
        ref={frame}
        tabIndex={0}
        role="application"
        aria-label={label}
        style={{ position: "relative" }}
        onPointerDownCapture={pointerDown}
        onPointerMoveCapture={pointerMove}
        onPointerUpCapture={pointerUp}
        onPointerCancelCapture={cancel}
        onKeyDown={(event) => {
          const action = actionForKey(event.nativeEvent, event.timeStamp)
          if (action === null) return
          event.preventDefault()
          event.stopPropagation()
          act(action)
        }}
      >
        {/* alphaTab's own layers have a z-index of 1000, which must stay under the pad. */}
        <div {...partProps(parts, "score")} ref={host} style={{ isolation: "isolate" }} />
        {barBoxes.map(({ bar, box: rect }) => (
          <div key={bar} {...partProps(parts, "bar-selection")} aria-hidden style={{ ...placed(rect), zIndex: 0 }} />
        ))}
        {box === null ? null : (
          <>
            <div {...partProps(parts, "column")} aria-hidden style={{ ...placed(box.column), zIndex: 0 }} />
            <div {...partProps(parts, "cursor")} ref={mark} aria-hidden style={placed(box.cell)} />
          </>
        )}
        {target === null ? null : <div {...partProps(parts, "target")} aria-hidden style={placed(target.box.cell)} />}
        {floating ? entryPad(floated) : null}
      </div>
      {placement === "dock" ? entryPad(docked) : null}
    </div>
  )
}
