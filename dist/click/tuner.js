import { createElement as _createElement } from "react";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { partProps } from "../player/parts.js";
import { GUITAR_STANDARD_TUNING, signedCents, tunePitch, tuningStatus } from "./tuning.js";
/**
 * A tuner for the live pitch reading: the note name and how many cents it is
 * off, with a needle and the words to tune up or down, never colour alone.
 * Guitar mode targets the nearest string of standard tuning; chromatic mode
 * targets the nearest semitone.
 */
export function Tuner({ reading, mode = "guitar", onMode, parts }) {
    const tuned = reading !== null && reading.hz > 0 ? tunePitch(reading.hz, mode) : null;
    const range = mode === "guitar" ? 250 : 50;
    const cents = tuned?.cents ?? 0;
    const clamped = Math.max(-range, Math.min(range, cents));
    const needle = ((clamped + range) / (2 * range)) * 100;
    return (_jsxs("div", { ...partProps(parts, "root"), "data-mode": mode, "data-in-tune": tuned === null ? undefined : String(tuned.inTune), children: [onMode !== undefined && (_jsxs("label", { ...partProps(parts, "mode"), children: ["Tuning", _jsxs("select", { value: mode, onChange: (e) => onMode(e.currentTarget.value === "chromatic" ? "chromatic" : "guitar"), children: [_jsx("option", { value: "guitar", children: "Guitar standard" }), _jsx("option", { value: "chromatic", children: "Chromatic" })] })] })), tuned?.string != null && (_jsx("span", { ...partProps(parts, "target"), children: `${tuned.string.label} · ${tuned.string.name}` })), _jsx("span", { ...partProps(parts, "note"), children: tuned?.note ?? "—" }), _jsx("span", { ...partProps(parts, "cents"), children: tuned === null ? "—" : signedCents(tuned.cents) }), _jsx("span", { ...partProps(parts, "status"), children: tuned === null ? "Play a note" : tuningStatus(tuned.cents) }), _jsx("div", { ...partProps(parts, "meter"), role: "meter", "aria-label": "Tuning offset in cents", "aria-valuemin": -range, "aria-valuemax": range, "aria-valuenow": tuned === null ? undefined : Math.round(clamped), "aria-valuetext": tuned === null ? "No pitch" : signedCents(tuned.cents), children: _jsx("div", { ...partProps(parts, "needle"), style: { left: `${Math.round(needle * 100) / 100}%` } }) }), mode === "guitar" && (_jsx("ul", { ...partProps(parts, "strings"), children: GUITAR_STANDARD_TUNING.map((string) => (_createElement("li", { ...partProps(parts, "string"), key: string.midi, "data-midi": string.midi, "data-active": tuned?.string?.midi === string.midi ? "" : undefined }, `${string.label} ${string.name}`))) }))] }));
}
