import { createElement as _createElement } from "react";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { partProps } from "../player/parts.js";
import { useSoundingPitch } from "./live-pitch.js";
import { GUITAR_STRINGS, noteName, signedCents, tunePitch } from "./tuning.js";
/**
 * A tuner for the pitch sounding now: the note name and how many cents it is
 * off, with a needle and the words to tune up or down, never colour alone. In
 * guitar mode it also names the string. In silence it asks for a note.
 */
export function Tuner({ pitch, mode = "guitar", onMode, parts }) {
    const reading = useSoundingPitch(pitch);
    const tuned = reading === null ? null : tunePitch(reading.midi, mode);
    const string = mode === "guitar" ? GUITAR_STRINGS.find(({ midi }) => midi === tuned?.targetMidi) : undefined;
    // The needle's end: halfway to the next string, at the widest, or to the next semitone.
    const range = mode === "guitar" ? 250 : 50;
    const shown = Math.max(-range, Math.min(range, tuned?.cents ?? 0));
    return (_jsxs("div", { ...partProps(parts, "root"), "data-mode": mode, "data-in-tune": tuned === null ? undefined : String(tuned.status === "in tune"), children: [onMode !== undefined && (_jsxs("label", { ...partProps(parts, "mode"), children: ["Tuning", _jsxs("select", { value: mode, onChange: (e) => onMode(e.currentTarget.value === "chromatic" ? "chromatic" : "guitar"), children: [_jsx("option", { value: "guitar", children: "Guitar standard" }), _jsx("option", { value: "chromatic", children: "Chromatic" })] })] })), string !== undefined && _jsx("span", { ...partProps(parts, "target"), children: string.label }), _jsx("span", { ...partProps(parts, "note"), children: tuned === null ? "—" : noteName(tuned.targetMidi) }), _jsx("span", { ...partProps(parts, "cents"), children: tuned === null ? "—" : signedCents(tuned.cents) }), _jsx("span", { ...partProps(parts, "status"), children: tuned === null ? "Play a note" : tuned.status }), _jsx("div", { ...partProps(parts, "meter"), role: "meter", "aria-label": "Tuning offset in cents", "aria-valuemin": -range, "aria-valuemax": range, "aria-valuenow": Math.round(shown), "aria-valuetext": tuned === null ? "No pitch" : signedCents(tuned.cents), children: _jsx("div", { ...partProps(parts, "needle"), style: { left: `${Math.round(((shown + range) / (2 * range)) * 1e4) / 100}%` } }) }), mode === "guitar" && (_jsx("ul", { ...partProps(parts, "strings"), children: GUITAR_STRINGS.map(({ midi, label }) => (_createElement("li", { ...partProps(parts, "string"), key: midi, "data-midi": midi, "data-active": midi === string?.midi ? "" : undefined }, `${label} ${noteName(midi)}`))) }))] }));
}
