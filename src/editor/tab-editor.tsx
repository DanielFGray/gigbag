import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from "react"
import type { Settings } from "@coderline/alphatab"
import { partProps, type Parts } from "../player/parts.ts"
import { barWarning, describe, hintFor, VALUE_LABELS, VALUE_NAMES } from "./entry-words.ts"
import { canEditAsTab, EntrySession, NOTE_VALUES, read, type EntryAction } from "./entry-session.ts"
import { placed } from "./placed.ts"
import { actionForKey, KEY_HELP } from "./tab-keys.ts"
import { TECHNIQUE_NAMES, TECHNIQUES } from "./tab-techniques.ts"
import { useScoreSurface, type SlotBox } from "./use-score-surface.ts"

export type TabEditorSlot =
  | "root"
  | "toolbar"
  | "group"
  | "button"
  | "frame"
  | "score"
  | "column"
  | "cursor"
  | "status"
  | "warnings"
  | "hint"
  | "help"

export type TabEditorProps = {
  /**
   * The score as alphaTex. The editor starts from it, and starts again from it when it changes to a text the
   * editor did not write; the text it writes comes back through `onChange`.
   */
  tex: string
  /** Called with the new text after each change. Not called for cursor moves, nor before the first change. */
  onChange?: (tex: string) => void
  /** The track to edit, as an index into the score's tracks. Only that track is drawn. */
  track?: number
  /** Edits alphaTab's settings before the API is built, as `useScorePlayer`'s `configure` does. */
  configure?: (settings: Settings) => void
  /** The accessible name of the score area. */
  label?: string
  parts?: Parts<TabEditorSlot>
}

/**
 * A tab editor for one guitar track, worked from the keyboard: digits write frets, arrows move between beats
 * and strings, letters add techniques, and a click on a string puts the cursor there. alphaTab draws the score,
 * standard notation included when the track's staff shows it, and the editor draws its cursor over the tab.
 * Toolbar buttons do what their keys do and keep the focus on the score. Browser only: it reads `location`.
 *
 * A blank `tex` starts as an empty guitar part. A part with no stringed staff, or text alphaTab cannot read, shows
 * a line saying so in the status part, and the editor never changes it.
 *
 * Keys the editor uses stop at it, so an app's own shortcuts and a rich-text editor around it do not act on them.
 * A rich-text editor that reads keys before they reach the page, as ProseMirror does, must also be told to leave
 * events from inside the editor alone (for tiptap, a node view's `stopEvent`).
 *
 * The kit adds no styling. Each part carries `data-part`, and buttons carry `data-pressed` as the player's do.
 * The cursor and column are absolutely placed inside the frame, which the app should leave positioned.
 */
export function TabEditor(props: TabEditorProps) {
  const track = props.track ?? 0
  const written = useRef<Written>({ track, texts: new Set() })
  // A text the editor wrote can be edited, so it is not read a second time to find that out.
  const editable = useMemo(
    () => wrote(written.current, props.tex, track) || canEditAsTab(props.tex, track),
    [props.tex, track],
  )
  if (!editable) return <p {...partProps(props.parts, "status")}>This part cannot be edited as tab.</p>
  return <TabEditorBody {...props} written={written} />
}

/**
 * The texts the editor started from or wrote for a track, newest last. A `tex` that is one of them is the app
 * handing a text back, so it starts nothing.
 */
interface Written {
  track: number
  readonly texts: Set<string>
}

/** How many texts are kept: an app may hand one back some keys late, and each is as long as the score. */
const WRITTEN_KEPT = 32

const wrote = (written: Written, tex: string, track: number): boolean =>
  written.track === track && written.texts.has(tex)

function remember(written: Written, text: string): void {
  written.texts.delete(text)
  written.texts.add(text)
  if (written.texts.size > WRITTEN_KEPT) written.texts.delete(written.texts.values().next().value!)
}

/** Forgets the other texts: the editor has started again, from `tex`, and writes it as `text`. */
function restart(written: Written, track: number, tex: string, text: string): void {
  written.track = track
  written.texts.clear()
  remember(written, tex)
  remember(written, text)
}

function TabEditorBody({
  tex,
  onChange,
  track = 0,
  configure,
  label = "Tab editor",
  parts,
  written,
}: TabEditorProps & { written: RefObject<Written> }) {
  const host = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [session, setSession] = useState(() => new EntrySession(read(tex), track))
  const current = useRef(session)
  const [first] = useState(() => {
    const text = session.tex()
    restart(written.current, track, tex, text)
    return text
  })
  /** The last text sent to `onChange`, or the one the editor started from. */
  const sent = useRef(first)
  /** The session changes in place: this counts the actions taken, and `edits` those that changed the score. */
  const [, setActions] = useState(0)
  const [edits, setEdits] = useState(0)
  const [hint, setHint] = useState<string | null>(null)
  const [box, setBox] = useState<SlotBox | null>(null)
  const latest = useRef(onChange)
  latest.current = onChange
  const surface = useScoreSurface({ host, frame, score: session.score, track, rows: session.rows, edits, configure })

  const act = (action: EntryAction) => {
    const session = current.current
    const before = session.position()
    const changed = session.apply(action)
    setActions((count) => count + 1)
    setHint(changed ? null : hintFor(before, action))
    if (!changed) return
    setEdits((count) => count + 1)
    const text = session.tex()
    if (text === sent.current) return
    sent.current = text
    remember(written.current, text)
    latest.current?.(text)
  }

  // A text the editor did not write, or another track, starts it again.
  useEffect(() => {
    if (wrote(written.current, tex, track)) return
    const fresh = new EntrySession(read(tex), track)
    const text = fresh.tex()
    restart(written.current, track, tex, text)
    sent.current = text
    current.current = fresh
    setSession(fresh)
    setHint(null)
  }, [tex, track, written])

  const { cursor } = session
  useEffect(() => {
    setBox(surface.boxOf(cursor))
  }, [surface.renders, cursor])

  const position = session.position()
  const offLength = session.barsOffLength()

  const select = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    // alphaTab cancels the press on its surface, and with it the browser's own move of focus to the editor.
    frame.current?.focus({ preventScroll: true })
    const at = surface.slotAt(event.clientX, event.clientY)
    if (at !== null) act({ type: "select", ...at, row: at.row ?? cursor.row })
  }

  const button = (name: string, pressed: boolean | undefined, action: EntryAction, children: ReactNode = name) => (
    <button
      key={name}
      {...partProps(parts, "button")}
      type="button"
      title={name}
      aria-label={name}
      aria-pressed={pressed}
      data-pressed={pressed === true ? "true" : "false"}
      // Pressing the button keeps the focus on the score, so typing goes on there.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => act(action)}
    >
      {children}
    </button>
  )

  return (
    <div {...partProps(parts, "root")}>
      <div {...partProps(parts, "toolbar")} role="toolbar" aria-label="Tab tools">
        <div {...partProps(parts, "group")} role="group" aria-label="Note value">
          {NOTE_VALUES.slice(0, 6).map((value) =>
            button(
              VALUE_NAMES[value],
              position.duration === value,
              { type: "duration", duration: value },
              VALUE_LABELS[value],
            ),
          )}
          {button("Dotted", position.dotted, { type: "dot" }, "Dot")}
          {button("Triplet", position.triplet, { type: "triplet" }, "3")}
          {button("Rest", position.rest, { type: "rest" }, "Rest")}
        </div>
        <div {...partProps(parts, "group")} role="group" aria-label="Techniques">
          {TECHNIQUE_NAMES.map((technique) =>
            button(
              `${TECHNIQUES[technique].name} (${TECHNIQUES[technique].key.toUpperCase()})`,
              position.techniques.has(technique),
              { type: "technique", technique },
              TECHNIQUES[technique].label,
            ),
          )}
        </div>
        <div {...partProps(parts, "group")} role="group" aria-label="Edit">
          {button("Insert a beat (I)", undefined, { type: "insertBeat" }, "Insert")}
          {button("Delete (Delete)", undefined, { type: "delete" }, "Delete")}
          {button("Undo (Ctrl Z)", undefined, { type: "undo" }, "Undo")}
          {button("Redo (Ctrl Shift Z)", undefined, { type: "redo" }, "Redo")}
        </div>
      </div>
      <div
        {...partProps(parts, "frame")}
        ref={frame}
        tabIndex={0}
        role="application"
        aria-label={label}
        style={{ position: "relative" }}
        // alphaTab handles pointer events on its surface, so the editor listens to them in the capture phase.
        onPointerDownCapture={select}
        onKeyDown={(event) => {
          const action = actionForKey(event.nativeEvent, event.timeStamp)
          if (action === null) return
          event.preventDefault()
          event.stopPropagation()
          act(action)
        }}
      >
        <div {...partProps(parts, "score")} ref={host} />
        {box === null ? null : (
          <>
            <div {...partProps(parts, "column")} aria-hidden style={placed(box.column)} />
            <div {...partProps(parts, "cursor")} aria-hidden style={placed(box.cell)} />
          </>
        )}
      </div>
      <p {...partProps(parts, "status")} aria-live="polite">
        {describe(position)}
      </p>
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
      <details {...partProps(parts, "help")}>
        <summary>Keys</summary>
        <dl>
          {KEY_HELP.map(([keys, does]) => (
            <div key={keys}>
              <dt>{keys}</dt>
              <dd>{does}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  )
}
