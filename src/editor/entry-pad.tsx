/**
 * The touch pad: one set of buttons for entry, floating by the note or docked
 * under the score. It only says what was pressed; the editor does it.
 */
import { useState, type CSSProperties, type ReactNode, type Ref } from "react"
import { model } from "@coderline/alphatab"
import { partProps, type Parts } from "../player/parts.ts"
import { NOTE_VALUES, type EntryAction, type EntryPosition } from "./entry-session.ts"
import { VALUE_LABELS, VALUE_NAMES } from "./entry-words.ts"
import type { Row } from "./rows.ts"
import { TECHNIQUES, type Technique } from "./tab-techniques.ts"

/** Where the pad is: by the note it edits, or docked under the score. */
export type PadPlacement = "note" | "dock"

export type EntryPadSlot = "pad" | "padGroup" | "key"

export interface EntryPadProps {
  readonly placement: PadPlacement
  readonly drums: boolean
  readonly rows: ReadonlyArray<Row>
  readonly position: EntryPosition
  readonly act: (action: EntryAction) => void
  readonly onPlacement: (placement: PadPlacement) => void
  readonly onClose: () => void
  readonly style: CSSProperties
  readonly padRef: Ref<HTMLDivElement>
  readonly parts?: Parts<EntryPadSlot> | undefined
}

/** How many frets one page of the pad shows: 0 to 12, or 12 to 24. Higher ones are typed. */
const FRETS_PER_PAGE = 13
const HIGH_PAGE = 12

const DYNAMICS = [
  ["pp", model.DynamicValue.PP],
  ["p", model.DynamicValue.P],
  ["mp", model.DynamicValue.MP],
  ["mf", model.DynamicValue.MF],
  ["f", model.DynamicValue.F],
  ["ff", model.DynamicValue.FF],
] as const

export function EntryPad({
  placement,
  drums,
  rows,
  position,
  act,
  onPlacement,
  onClose,
  style,
  padRef,
  parts,
}: EntryPadProps) {
  const [high, setHigh] = useState(false)
  const firstFret = high ? HIGH_PAGE : 0

  const key = (name: string, press: () => void, pressed?: boolean, children: ReactNode = name) => (
    <button
      key={name}
      {...partProps(parts, "key")}
      type="button"
      title={name}
      aria-label={name}
      aria-pressed={pressed}
      data-pressed={pressed === true ? "true" : "false"}
      style={{ minWidth: 0, minHeight: 40, touchAction: "manipulation" }}
      // Pressing a key keeps the focus on the score, so typing goes on there.
      onMouseDown={(event) => event.preventDefault()}
      onClick={press}
    >
      {children}
    </button>
  )
  const action = (name: string, does: EntryAction, pressed?: boolean, children?: ReactNode) =>
    key(name, () => act(does), pressed, children)
  const technique = (name: Technique) =>
    action(
      TECHNIQUES[name].name,
      { type: "technique", technique: name },
      position.techniques.has(name),
      TECHNIQUES[name].label,
    )
  const group = (label: string, columns: number, children: ReactNode) => (
    <div
      {...partProps(parts, "padGroup")}
      role="group"
      aria-label={label}
      style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 2 }}
    >
      {children}
    </div>
  )

  return (
    <div
      {...partProps(parts, "pad")}
      ref={padRef}
      role="toolbar"
      aria-label="Entry pad"
      data-placement={placement}
      style={style}
    >
      {group(
        "Cursor",
        6,
        <>
          {action("Previous beat", { type: "move", by: -1 }, undefined, "◀")}
          {action("Next beat", { type: "move", by: 1 }, undefined, "▶")}
          {action(drums ? "Piece above" : "Higher string", { type: "row", by: -1 }, undefined, "▲")}
          {action(drums ? "Piece below" : "Lower string", { type: "row", by: 1 }, undefined, "▼")}
          {key(
            placement === "note" ? "Dock the pad" : "Undock the pad",
            () => onPlacement(placement === "note" ? "dock" : "note"),
            undefined,
            placement === "note" ? "Dock" : "Undock",
          )}
          {placement === "note" ? key("Close the pad", onClose, undefined, "✕") : null}
        </>,
      )}
      {drums
        ? group(
            "Drum pieces",
            4,
            rows.map((row, i) => action(row.name, { type: "hit", row: i + 1 }, position.filled.has(i + 1))),
          )
        : group(
            "Frets",
            7,
            <>
              {Array.from({ length: FRETS_PER_PAGE }, (_, i) => firstFret + i).map((fret) =>
                action(`Fret ${fret}`, { type: "fret", fret }, position.fret === fret, String(fret)),
              )}
              {key("Higher frets", () => setHigh(!high), high, "12+")}
            </>,
          )}
      {group(
        "Note",
        6,
        <>
          {action("Delete", { type: "delete" }, undefined, "⌫")}
          {action("Rest", { type: "rest" }, position.rest)}
          {/* Next does not move on past a last rest, so this is how touch writes after one. */}
          {action("Insert a beat", { type: "insertBeat" }, undefined, "+ Beat")}
          {drums ? null : technique("tie")}
          {technique("ghost")}
          {technique("accent")}
        </>,
      )}
      {group(
        "Note value",
        8,
        <>
          {NOTE_VALUES.slice(0, 6).map((value) =>
            action(
              VALUE_NAMES[value],
              { type: "duration", duration: value },
              position.duration === value,
              VALUE_LABELS[value],
            ),
          )}
          {action("Dotted", { type: "dot" }, position.dotted, "Dot")}
          {action("Triplet", { type: "triplet" }, position.triplet, "3")}
        </>,
      )}
      {group(
        "Dynamics",
        6,
        DYNAMICS.map(([name, value]) =>
          action(name, { type: "dynamics", dynamics: value }, position.dynamics === value),
        ),
      )}
    </div>
  )
}
