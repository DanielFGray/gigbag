import { partProps, type Parts } from "../player/parts.ts"
import { type LivePitch, useSoundingPitch } from "./live-pitch.ts"
import { GUITAR_STRINGS, noteName, signedCents, tunePitch, type TuningMode } from "./tuning.ts"

export type TunerProps = {
  /** The hook's `pitch`. The tuner reads it itself, so a reading renders only the parts that show it. */
  readonly pitch: LivePitch
  /** Defaults to guitar. */
  readonly mode?: TuningMode
  /** Called when the player picks a mode; without it the mode picker is not shown. */
  readonly onMode?: (mode: TuningMode) => void
  parts?: Parts<"root" | "mode" | "note" | "target" | "cents" | "status" | "meter" | "needle" | "strings" | "string">
}

/**
 * A tuner for the pitch sounding now: the note name and how many cents it is
 * off, with a needle and the words to tune up or down, never colour alone. In
 * guitar mode it also names the string. In silence it asks for a note.
 */
export function Tuner({ pitch, mode = "guitar", onMode, parts }: TunerProps) {
  const reading = useSoundingPitch(pitch)
  const tuned = reading === null ? null : tunePitch(reading.midi, mode)
  const string = mode === "guitar" ? GUITAR_STRINGS.find(({ midi }) => midi === tuned?.targetMidi) : undefined
  // The needle's end: halfway to the next string, at the widest, or to the next semitone.
  const range = mode === "guitar" ? 250 : 50
  const shown = Math.max(-range, Math.min(range, tuned?.cents ?? 0))
  return (
    <div
      {...partProps(parts, "root")}
      data-mode={mode}
      data-in-tune={tuned === null ? undefined : String(tuned.status === "in tune")}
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
      {string !== undefined && <span {...partProps(parts, "target")}>{string.label}</span>}
      <span {...partProps(parts, "note")}>{tuned === null ? "—" : noteName(tuned.targetMidi)}</span>
      <span {...partProps(parts, "cents")}>{tuned === null ? "—" : signedCents(tuned.cents)}</span>
      <span {...partProps(parts, "status")}>{tuned === null ? "Play a note" : tuned.status}</span>
      <div
        {...partProps(parts, "meter")}
        role="meter"
        aria-label="Tuning offset in cents"
        aria-valuemin={-range}
        aria-valuemax={range}
        aria-valuenow={Math.round(shown)}
        aria-valuetext={tuned === null ? "No pitch" : signedCents(tuned.cents)}
      >
        <div
          {...partProps(parts, "needle")}
          style={{ left: `${Math.round(((shown + range) / (2 * range)) * 1e4) / 100}%` }}
        />
      </div>
      {mode === "guitar" && (
        <ul {...partProps(parts, "strings")}>
          {GUITAR_STRINGS.map(({ midi, label }) => (
            <li
              {...partProps(parts, "string")}
              key={midi}
              data-midi={midi}
              data-active={midi === string?.midi ? "" : undefined}
            >
              {`${label} ${noteName(midi)}`}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
