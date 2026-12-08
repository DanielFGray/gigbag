import { useRef, useState } from "react"
import { MAX_SPEED, MIN_SPEED } from "../charts/speed-trainer.ts"
import { partProps, type Parts } from "./parts.ts"

export type SpeedInputProps = {
  speed: number
  onSpeed: (speed: number) => void
  parts?: Parts<"root" | "input">
}

/**
 * The playback speed as a number the player types, such as 0.75. A value inside the speed range applies as soon as
 * it is in the field, so the field's arrows, the arrow keys and the mouse wheel change the speed at once. Other text
 * waits until the field loses focus or Enter is pressed, so a half-typed value is not clamped under the player's
 * fingers. Escape puts back the speed from before the edit.
 */
export function SpeedInput({ speed, onSpeed, parts }: SpeedInputProps) {
  const shown = String(Number.parseFloat(speed.toFixed(3)))
  // The field's text while the player edits it; null shows the speed.
  const [draft, setDraft] = useState<string | null>(null)
  const before = useRef(speed)

  return (
    <label {...partProps(parts, "root")}>
      Speed
      <input
        {...partProps(parts, "input")}
        type="number"
        min={MIN_SPEED}
        max={MAX_SPEED}
        step={0.05}
        inputMode="decimal"
        value={draft ?? shown}
        onChange={(e) => {
          if (draft === null) before.current = speed
          const text = e.currentTarget.value
          setDraft(text)
          const typed = Number.parseFloat(text)
          if (inRange(typed)) onSpeed(typed)
        }}
        onBlur={() => {
          const typed = Number.parseFloat(draft ?? "")
          // A value inside the range was sent while it was typed; the player clamps one outside it.
          if (Number.isFinite(typed) && !inRange(typed)) onSpeed(typed)
          setDraft(null)
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur()
          if (e.key === "Escape" && draft !== null) {
            if (before.current !== speed) onSpeed(before.current)
            setDraft(null)
          }
        }}
      />
      ×
    </label>
  )
}

const inRange = (speed: number) => speed >= MIN_SPEED && speed <= MAX_SPEED
