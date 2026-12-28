import { partProps, type Parts } from "../player/parts.ts"
import type { PitchPoint } from "./pitch.ts"
import { GUITAR_STANDARD_TUNING, signedCents, tunePitch, tuningStatus, type TuningMode } from "./tuning.ts"

export type TunerProps = {
  /** The latest live pitch, or null before the mic hears one. */
  readonly reading: Pick<PitchPoint, "hz"> | null
  /** Guitar standard tuning (nearest string) or chromatic (nearest semitone). Defaults to guitar. */
  readonly mode?: TuningMode
  /** Called when the player picks a mode; without it the mode picker is not shown. */
  readonly onMode?: (mode: TuningMode) => void
  parts?: Parts<"root" | "mode" | "note" | "target" | "cents" | "status" | "meter" | "needle" | "strings" | "string">
}

/**
 * A tuner for the live pitch reading: the note name and how many cents it is
 * off, with a needle and the words to tune up or down, never colour alone.
 * Guitar mode targets the nearest string of standard tuning; chromatic mode
 * targets the nearest semitone.
 */
export function Tuner({ reading, mode = "guitar", onMode, parts }: TunerProps) {
  const tuned = reading !== null && reading.hz > 0 ? tunePitch(reading.hz, mode) : null
  const range = mode === "guitar" ? 250 : 50
  const cents = tuned?.cents ?? 0
  const clamped = Math.max(-range, Math.min(range, cents))
  const needle = ((clamped + range) / (2 * range)) * 100
  return (
    <div
      {...partProps(parts, "root")}
      data-mode={mode}
      data-in-tune={tuned === null ? undefined : String(tuned.inTune)}
    >
      {onMode !== undefined && (
        <label {...partProps(parts, "mode")}>
          Tuning
          <select value={mode} onChange={(e) => onMode(e.currentTarget.value === "chromatic" ? "chromatic" : "guitar")}>
            <option value="guitar">Guitar standard</option>
            <option value="chromatic">Chromatic</option>
          </select>
        </label>
      )}
      {tuned?.string != null && (
        <span {...partProps(parts, "target")}>{`${tuned.string.label} · ${tuned.string.name}`}</span>
      )}
      <span {...partProps(parts, "note")}>{tuned?.note ?? "—"}</span>
      <span {...partProps(parts, "cents")}>{tuned === null ? "—" : signedCents(tuned.cents)}</span>
      <span {...partProps(parts, "status")}>{tuned === null ? "Play a note" : tuningStatus(tuned.cents)}</span>
      <div
        {...partProps(parts, "meter")}
        role="meter"
        aria-label="Tuning offset in cents"
        aria-valuemin={-range}
        aria-valuemax={range}
        aria-valuenow={tuned === null ? undefined : Math.round(clamped)}
        aria-valuetext={tuned === null ? "No pitch" : signedCents(tuned.cents)}
      >
        <div {...partProps(parts, "needle")} style={{ left: `${Math.round(needle * 100) / 100}%` }} />
      </div>
      {mode === "guitar" && (
        <ul {...partProps(parts, "strings")}>
          {GUITAR_STANDARD_TUNING.map((string) => (
            <li
              {...partProps(parts, "string")}
              key={string.midi}
              data-midi={string.midi}
              data-active={tuned?.string?.midi === string.midi ? "" : undefined}
            >
              {`${string.label} ${string.name}`}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
