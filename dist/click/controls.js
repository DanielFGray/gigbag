import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useRef, useState } from "react";
import { partProps } from "../player/parts.js";
import { SUBDIVISIONS } from "./report.js";
export const MIN_BPM = 30;
export const MAX_BPM = 300;
/** The bar lengths the bar picker offers, in clicks. */
export const MAX_BEATS_PER_BAR = 12;
/**
 * Starts and stops one click mode. While pressed it counts the bar, "Listen · 3",
 * and carries the beat in `data-beat` for a stylesheet that flashes on the click.
 */
export function ClickButton({ label, pressed, beat, beatsPerBar, onToggle, parts }) {
    const counting = pressed && beat !== null;
    return (_jsx("button", { ...partProps(parts, "root"), type: "button", "aria-pressed": pressed, "data-beat": counting ? beat : undefined, onClick: onToggle, children: counting ? `${label} · ${(beat % beatsPerBar) + 1}` : label }));
}
/**
 * The click's tempo as a number the player types or steps. A value inside the
 * BPM range applies as soon as it is in the field, so the field's arrows, the
 * arrow keys and the mouse wheel change the tempo at once. Other text waits
 * until the field loses focus or Enter is pressed; Escape puts back the tempo
 * from before the edit.
 */
export function BpmInput({ bpm, onBpm, parts }) {
    const shown = String(bpm);
    // The field's text while the player edits it; null shows the tempo.
    const [draft, setDraft] = useState(null);
    const before = useRef(bpm);
    return (_jsxs("label", { ...partProps(parts, "root"), children: ["Tempo", _jsx("input", { ...partProps(parts, "input"), type: "number", min: MIN_BPM, max: MAX_BPM, step: 1, inputMode: "numeric", value: draft ?? shown, onChange: (e) => {
                    if (draft === null)
                        before.current = bpm;
                    const text = e.currentTarget.value;
                    setDraft(text);
                    const typed = Number.parseFloat(text);
                    if (inBpmRange(typed))
                        onBpm(Math.round(typed));
                }, onBlur: (e) => {
                    const typed = Number.parseFloat(draft ?? e.currentTarget.value);
                    // A value inside the range was sent on change; clamp values outside it (or direct value edits without input events).
                    if (Number.isFinite(typed) && !inBpmRange(typed))
                        onBpm(clampBpm(typed));
                    else if (draft === null && Number.isFinite(typed) && typed !== bpm)
                        onBpm(clampBpm(typed));
                    setDraft(null);
                }, onKeyDown: (e) => {
                    if (e.key === "Enter")
                        e.currentTarget.blur();
                    if (e.key === "Escape" && draft !== null) {
                        if (before.current !== bpm)
                            onBpm(before.current);
                        setDraft(null);
                    }
                } }), "BPM"] }));
}
const inBpmRange = (bpm) => bpm >= MIN_BPM && bpm <= MAX_BPM;
/** A tempo the click plays: a whole number of beats per minute within MIN_BPM and MAX_BPM. */
export const clampBpm = (bpm) => Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
/** Clicks in a bar, from 1 to MAX_BEATS_PER_BAR. */
export function BeatsPerBarSelect({ beatsPerBar, onBeatsPerBar, parts }) {
    return (_jsxs("label", { ...partProps(parts, "root"), children: ["Beats per bar", _jsx("select", { ...partProps(parts, "select"), value: beatsPerBar, onChange: (e) => onBeatsPerBar(Number(e.currentTarget.value)), children: Array.from({ length: MAX_BEATS_PER_BAR }, (_, i) => (_jsx("option", { value: i + 1, children: i + 1 }, i + 1))) })] }));
}
/** The grid the notes are scored against, in notes per click. */
export function SubdivisionSelect({ subdivision, onSubdivision, parts }) {
    return (_jsxs("label", { ...partProps(parts, "root"), children: ["Notes aim at", _jsx("select", { ...partProps(parts, "select"), value: subdivision, onChange: (e) => {
                    const typed = e.currentTarget.value;
                    const chosen = SUBDIVISIONS.find(([value]) => String(value) === typed);
                    if (chosen)
                        onSubdivision(chosen[0]);
                }, children: SUBDIVISIONS.map(([value, label]) => (_jsx("option", { value: value, children: label }, value))) })] }));
}
/**
 * The input to listen on. A chosen mic the browser does not list (unplugged,
 * or the list not read yet) stays chosen and shows as "Chosen microphone", so a
 * saved choice is not lost on a page load.
 */
export function MicPicker({ mics, micId, onMic, parts }) {
    const listed = micId === null || mics.some((mic) => mic.id === micId);
    return (_jsxs("label", { ...partProps(parts, "root"), children: ["Microphone", _jsxs("select", { ...partProps(parts, "select"), value: micId ?? DEFAULT_MIC, onChange: (e) => onMic(e.currentTarget.value === DEFAULT_MIC ? null : e.currentTarget.value), children: [_jsx("option", { value: DEFAULT_MIC, children: "The browser's default" }), !listed && _jsx("option", { value: micId, children: "Chosen microphone" }), mics.map((mic) => (_jsx("option", { value: mic.id, children: mic.label }, mic.id)))] })] }));
}
/** The picker's value for the default mic. `micsFrom` lists no input with an empty id, so it is free. */
const DEFAULT_MIC = "";
