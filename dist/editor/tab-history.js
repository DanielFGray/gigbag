import { applyCommand } from "./tab-edit.js";
/** The most steps kept to undo. */
export const MAX_UNDO = 200;
export const startHistory = (state) => ({ past: [], present: state, future: [] });
export function record(history, command) {
    const before = history.present;
    const next = applyCommand(before, command);
    if (next.tex === before.tex)
        return { ...history, present: next };
    const joined = command.type === "digit" &&
        before.typed !== null &&
        next.typed !== null &&
        next.typed.fret === before.typed.fret * 10 + command.digit;
    if (joined)
        return { ...history, present: next, future: [] };
    return { past: [...history.past, before].slice(-MAX_UNDO), present: next, future: [] };
}
export function undo(history) {
    const previous = history.past.at(-1);
    if (previous === undefined)
        return history;
    return {
        past: history.past.slice(0, -1),
        present: { ...previous, typed: null },
        future: [history.present, ...history.future],
    };
}
export function redo(history) {
    const [next, ...rest] = history.future;
    if (next === undefined)
        return history;
    return { past: [...history.past, history.present], present: { ...next, typed: null }, future: rest };
}
