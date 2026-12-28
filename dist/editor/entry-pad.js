import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * The touch pad: one set of buttons for entry, floating by the note or docked
 * under the score. It only says what was pressed; the editor does it.
 */
import { useState } from "react";
import { model } from "@coderline/alphatab";
import { partProps } from "../player/parts.js";
import { NOTE_VALUES } from "./entry-session.js";
import { VALUE_LABELS, VALUE_NAMES } from "./entry-words.js";
import { TECHNIQUES } from "./tab-techniques.js";
/** How many frets one page of the pad shows: 0 to 12, or 12 to 24. Higher ones are typed. */
const FRETS_PER_PAGE = 13;
const HIGH_PAGE = 12;
const DYNAMICS = [
    ["pp", model.DynamicValue.PP],
    ["p", model.DynamicValue.P],
    ["mp", model.DynamicValue.MP],
    ["mf", model.DynamicValue.MF],
    ["f", model.DynamicValue.F],
    ["ff", model.DynamicValue.FF],
];
export function EntryPad({ placement, drums, rows, position, act, onPlacement, onClose, style, padRef, parts, }) {
    const [high, setHigh] = useState(false);
    const firstFret = high ? HIGH_PAGE : 0;
    const key = (name, press, pressed, children = name) => (_jsx("button", { ...partProps(parts, "key"), type: "button", title: name, "aria-label": name, "aria-pressed": pressed, "data-pressed": pressed === true ? "true" : "false", style: { minWidth: 0, minHeight: 40, touchAction: "manipulation" }, 
        // Pressing a key keeps the focus on the score, so typing goes on there.
        onMouseDown: (event) => event.preventDefault(), onClick: press, children: children }, name));
    const action = (name, does, pressed, children) => key(name, () => act(does), pressed, children);
    const technique = (name) => action(TECHNIQUES[name].name, { type: "technique", technique: name }, position.techniques.has(name), TECHNIQUES[name].label);
    const group = (label, columns, children) => (_jsx("div", { ...partProps(parts, "padGroup"), role: "group", "aria-label": label, style: { display: "grid", gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 2 }, children: children }));
    return (_jsxs("div", { ...partProps(parts, "pad"), ref: padRef, role: "toolbar", "aria-label": "Entry pad", "data-placement": placement, style: style, children: [group("Cursor", 6, _jsxs(_Fragment, { children: [action("Previous beat", { type: "move", by: -1 }, undefined, "◀"), action("Next beat", { type: "move", by: 1 }, undefined, "▶"), action(drums ? "Piece above" : "Higher string", { type: "row", by: -1 }, undefined, "▲"), action(drums ? "Piece below" : "Lower string", { type: "row", by: 1 }, undefined, "▼"), key(placement === "note" ? "Dock the pad" : "Undock the pad", () => onPlacement(placement === "note" ? "dock" : "note"), undefined, placement === "note" ? "Dock" : "Undock"), placement === "note" ? key("Close the pad", onClose, undefined, "✕") : null] })), drums
                ? group("Drum pieces", 4, rows.map((row, i) => action(row.name, { type: "hit", row: i + 1 }, position.filled.has(i + 1))))
                : group("Frets", 7, _jsxs(_Fragment, { children: [Array.from({ length: FRETS_PER_PAGE }, (_, i) => firstFret + i).map((fret) => action(`Fret ${fret}`, { type: "fret", fret }, position.fret === fret, String(fret))), key("Higher frets", () => setHigh(!high), high, "12+")] })), group("Note", 6, _jsxs(_Fragment, { children: [action("Delete", { type: "delete" }, undefined, "⌫"), action("Rest", { type: "rest" }, position.rest), action("Insert a beat", { type: "insertBeat" }, undefined, "+ Beat"), drums ? null : technique("tie"), technique("ghost"), technique("accent")] })), group("Note value", 8, _jsxs(_Fragment, { children: [NOTE_VALUES.slice(0, 6).map((value) => action(VALUE_NAMES[value], { type: "duration", duration: value }, position.duration === value, VALUE_LABELS[value])), action("Dotted", { type: "dot" }, position.dotted, "Dot"), action("Triplet", { type: "triplet" }, position.triplet, "3")] })), group("Dynamics", 6, DYNAMICS.map(([name, value]) => action(name, { type: "dynamics", dynamics: value }, position.dynamics === value)))] }));
}
