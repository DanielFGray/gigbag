import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useMemo, useRef, useState, } from "react";
import { AlphaTabApi, LayoutMode, PlayerMode, Settings } from "@coderline/alphatab";
import { TICKS_PER_QUARTER } from "../charts/score-bars.js";
import { alphaTabAssetUrls } from "../index.js";
import { inkFrom } from "../player/ink.js";
import { partProps } from "../player/parts.js";
import { actionForKey, KEY_HELP } from "./tab-keys.js";
import { canEditAsTab, NOTE_VALUES, tabStaff, TabSession, } from "./tab-session.js";
import { TECHNIQUE_NAMES, TECHNIQUES } from "./tab-techniques.js";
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
export function TabEditor(props) {
    const track = props.track ?? 0;
    const written = useRef({ track, texts: new Set() });
    // A text the editor wrote can be edited, so it is not read a second time to find that out.
    const editable = useMemo(() => wrote(written.current, props.tex, track) || canEditAsTab(props.tex, track), [props.tex, track]);
    if (!editable)
        return _jsx("p", { ...partProps(props.parts, "status"), children: "This part cannot be edited as tab." });
    return _jsx(TabEditorBody, { ...props, written: written });
}
/** How many texts are kept: an app may hand one back some keys late, and each is as long as the score. */
const WRITTEN_KEPT = 32;
const wrote = (written, tex, track) => written.track === track && written.texts.has(tex);
function remember(written, text) {
    written.texts.delete(text);
    written.texts.add(text);
    if (written.texts.size > WRITTEN_KEPT)
        written.texts.delete(written.texts.values().next().value);
}
/** Forgets the other texts: the editor has started again, from `tex`, and writes it as `text`. */
function restart(written, track, tex, text) {
    written.track = track;
    written.texts.clear();
    remember(written, tex);
    remember(written, text);
}
function TabEditorBody({ tex, onChange, track = 0, configure, label = "Tab editor", parts, written, }) {
    const host = useRef(null);
    const frame = useRef(null);
    const api = useRef(null);
    const [session, setSession] = useState(() => new TabSession(tex, track));
    const current = useRef(session);
    const [first] = useState(() => {
        const text = session.tex();
        restart(written.current, track, tex, text);
        return text;
    });
    /** The last text sent to `onChange`, or the one the editor started from. */
    const sent = useRef(first);
    /** The session changes in place: this counts the actions taken, and `edits` those that changed the score. */
    const [, setActions] = useState(0);
    const [edits, setEdits] = useState(0);
    const [hint, setHint] = useState(null);
    const [renders, setRenders] = useState(0);
    const [box, setBox] = useState(null);
    const latest = useRef({ onChange, configure });
    latest.current = { onChange, configure };
    const act = (action) => {
        const session = current.current;
        const before = session.position();
        const changed = session.apply(action);
        setActions((count) => count + 1);
        setHint(changed ? null : hintFor(before, action));
        if (!changed)
            return;
        setEdits((count) => count + 1);
        const text = session.tex();
        if (text === sent.current)
            return;
        sent.current = text;
        remember(written.current, text);
        latest.current.onChange?.(text);
    };
    // A text the editor did not write, or another track, starts it again.
    useEffect(() => {
        if (wrote(written.current, tex, track))
            return;
        const fresh = new TabSession(tex, track);
        const text = fresh.tex();
        restart(written.current, track, tex, text);
        sent.current = text;
        current.current = fresh;
        setSession(fresh);
        setHint(null);
    }, [tex, track, written]);
    useEffect(() => {
        const element = host.current;
        if (!element)
            return;
        const settings = new Settings();
        const urls = alphaTabAssetUrls();
        settings.core.engine = "svg";
        settings.core.scriptFile = urls.scriptFile;
        settings.core.fontDirectory = urls.fontDirectory;
        settings.core.includeNoteBounds = true;
        settings.player.playerMode = PlayerMode.Disabled;
        settings.display.layoutMode = LayoutMode.Page;
        inkFrom(settings, getComputedStyle(element).color);
        latest.current.configure?.(settings);
        const made = new AlphaTabApi(element, settings);
        made.postRenderFinished.on(() => setRenders((count) => count + 1));
        api.current = made;
        return () => {
            api.current = null;
            made.destroy();
        };
    }, []);
    useEffect(() => {
        api.current?.renderScore(session.score, [session.cursor.track]);
    }, [session, edits]);
    const { cursor } = session;
    useEffect(() => {
        const made = api.current;
        setBox(made === null ? null : cursorBox(made, host.current, frame.current, cursor));
    }, [renders, cursor]);
    const position = session.position();
    const offLength = session.barsOffLength();
    const select = (event) => {
        if (event.button !== 0)
            return;
        // alphaTab cancels the press on its surface, and with it the browser's own move of focus to the editor.
        frame.current?.focus({ preventScroll: true });
        const made = api.current;
        const at = made === null ? null : cursorAt(made, host.current, track, event.clientX, event.clientY);
        if (at !== null)
            act({ type: "select", ...at, string: at.string ?? cursor.string });
    };
    const button = (name, pressed, action, children = name) => (_jsx("button", { ...partProps(parts, "button"), type: "button", title: name, "aria-label": name, "aria-pressed": pressed, "data-pressed": pressed === true ? "true" : "false", 
        // Pressing the button keeps the focus on the score, so typing goes on there.
        onMouseDown: (event) => event.preventDefault(), onClick: () => act(action), children: children }, name));
    return (_jsxs("div", { ...partProps(parts, "root"), children: [_jsxs("div", { ...partProps(parts, "toolbar"), role: "toolbar", "aria-label": "Tab tools", children: [_jsxs("div", { ...partProps(parts, "group"), role: "group", "aria-label": "Note value", children: [NOTE_VALUES.slice(0, 6).map((value) => button(VALUE_NAMES[value], position.duration === value, { type: "duration", duration: value }, VALUE_LABELS[value])), button("Dotted", position.dotted, { type: "dot" }, "Dot"), button("Triplet", position.triplet, { type: "triplet" }, "3"), button("Rest", position.rest, { type: "rest" }, "Rest")] }), _jsx("div", { ...partProps(parts, "group"), role: "group", "aria-label": "Techniques", children: TECHNIQUE_NAMES.map((technique) => button(`${TECHNIQUES[technique].name} (${TECHNIQUES[technique].key.toUpperCase()})`, position.techniques.has(technique), { type: "technique", technique }, TECHNIQUES[technique].label)) }), _jsxs("div", { ...partProps(parts, "group"), role: "group", "aria-label": "Edit", children: [button("Insert a beat (I)", undefined, { type: "insertBeat" }, "Insert"), button("Delete (Delete)", undefined, { type: "delete" }, "Delete"), button("Undo (Ctrl Z)", undefined, { type: "undo" }, "Undo"), button("Redo (Ctrl Shift Z)", undefined, { type: "redo" }, "Redo")] })] }), _jsxs("div", { ...partProps(parts, "frame"), ref: frame, tabIndex: 0, role: "application", "aria-label": label, style: { position: "relative" }, 
                // alphaTab handles pointer events on its surface, so the editor listens to them in the capture phase.
                onPointerDownCapture: select, onKeyDown: (event) => {
                    const action = actionForKey(event.nativeEvent, event.timeStamp);
                    if (action === null)
                        return;
                    event.preventDefault();
                    event.stopPropagation();
                    act(action);
                }, children: [_jsx("div", { ...partProps(parts, "score"), ref: host }), box === null ? null : (_jsxs(_Fragment, { children: [_jsx("div", { ...partProps(parts, "column"), "aria-hidden": true, style: placed(box.column) }), _jsx("div", { ...partProps(parts, "cursor"), "aria-hidden": true, style: placed(box.cell) })] }))] }), _jsx("p", { ...partProps(parts, "status"), "aria-live": "polite", children: describe(position) }), hint === null ? null : (_jsx("p", { ...partProps(parts, "hint"), role: "status", children: hint })), offLength.length === 0 ? null : (_jsx("ul", { ...partProps(parts, "warnings"), children: offLength.map(({ bar, ticks, expected }) => (_jsx("li", { children: `Bar ${bar + 1} is ${lengthWords(Math.abs(ticks - expected))} ${ticks > expected ? "too long" : "short"}.` }, bar))) })), _jsxs("details", { ...partProps(parts, "help"), children: [_jsx("summary", { children: "Keys" }), _jsx("dl", { children: KEY_HELP.map(([keys, does]) => (_jsxs("div", { children: [_jsx("dt", { children: keys }), _jsx("dd", { children: does })] }, keys))) })] })] }));
}
/** Why a technique did not hold, when it changed nothing. */
function hintFor(position, action) {
    if (action.type !== "technique")
        return null;
    if (position.fret === null && position.techniques.size === 0)
        return "Put a note on this string first.";
    return TECHNIQUES[action.technique].needs ?? null;
}
const VALUE_NAMES = {
    1: "Whole",
    2: "Half",
    4: "Quarter",
    8: "Eighth",
    16: "Sixteenth",
    32: "Thirty-second",
    64: "Sixty-fourth",
};
const VALUE_LABELS = { 1: "1", 2: "½", 4: "¼", 8: "⅛", 16: "16", 32: "32", 64: "64" };
/** The status line: where the cursor is and what it is on. */
export function describe(position) {
    const value = `${VALUE_NAMES[position.duration].toLowerCase()}${position.dotted ? ", dotted" : ""}${position.triplet ? ", triplet" : ""}`;
    const what = position.rest ? "rest" : position.fret === null ? "no note on this string" : `fret ${position.fret}`;
    return `Bar ${position.bar + 1}, beat ${position.beat + 1} of ${position.beats} · string ${position.string} (${position.stringName}) · ${value} · ${what}`;
}
/** A length in ticks as words: "a quarter note", "2 eighth notes". */
export function lengthWords(ticks) {
    for (const [length, name] of LENGTH_NAMES) {
        if (ticks === length)
            return `a${/^[aeiou8]/.test(name) ? "n" : ""} ${name}`;
    }
    for (const [length, name] of LENGTH_NAMES.slice(0, 6)) {
        if (ticks % length === 0)
            return `${ticks / length} ${name}s`;
    }
    return `${(ticks / TICKS_PER_QUARTER).toFixed(2)} quarter notes`;
}
const LENGTH_NAMES = [
    [TICKS_PER_QUARTER * 4, "whole note"],
    [TICKS_PER_QUARTER * 2, "half note"],
    [TICKS_PER_QUARTER, "quarter note"],
    [TICKS_PER_QUARTER / 2, "eighth note"],
    [TICKS_PER_QUARTER / 4, "sixteenth note"],
    [TICKS_PER_QUARTER / 8, "thirty-second note"],
    [TICKS_PER_QUARTER * 3, "dotted half note"],
    [(TICKS_PER_QUARTER * 3) / 2, "dotted quarter note"],
    [(TICKS_PER_QUARTER * 3) / 4, "dotted eighth note"],
    [TICKS_PER_QUARTER / 3, "eighth-note triplet"],
    [TICKS_PER_QUARTER / 6, "sixteenth-note triplet"],
];
const placed = (rect) => ({
    position: "absolute",
    left: rect.x,
    top: rect.y,
    width: rect.w,
    height: rect.h,
    pointerEvents: "none",
});
/**
 * The tab staff's bars as alphaTab laid them out, for the edited staff. A staff that shows standard notation and
 * tab has one bounds per notation in each bar, and alphaTab draws the tab last, so the last bounds is the tab's.
 */
function tabBars(made, staff) {
    const found = new Map();
    for (const system of made.boundsLookup?.staffSystems ?? []) {
        for (const masterBar of system.bars) {
            for (const bounds of masterBar.bars)
                if (bounds.bar.staff === staff)
                    found.set(bounds.bar, bounds);
        }
    }
    return found;
}
/** The offset of alphaTab's drawing surface inside the frame, as layout bounds are relative to the surface. */
function surfaceOffset(score, frame) {
    const surface = score?.querySelector(".at-surface");
    if (!surface || !frame)
        return { x: 0, y: 0 };
    const inner = surface.getBoundingClientRect();
    const outer = frame.getBoundingClientRect();
    return { x: inner.left - outer.left, y: inner.top - outer.top };
}
function cursorBox(made, score, frame, cursor) {
    const staff = made.score === null ? null : tabStaff(made.score, cursor.track);
    const bar = staff?.bars[cursor.bar];
    const beat = bar?.voices[0]?.beats[cursor.beat];
    if (!staff || !bar || !beat)
        return null;
    const bounds = tabBars(made, staff).get(bar);
    const beatBounds = bounds?.beats.find((candidate) => candidate.beat === beat);
    if (!bounds || !beatBounds)
        return null;
    const lines = bounds.visualBounds;
    const spacing = lines.h / Math.max(1, staff.tuning.length - 1);
    const offset = surfaceOffset(score, frame);
    const x = offset.x + beatBounds.onNotesX;
    return {
        column: { x: x - spacing, y: offset.y + lines.y - spacing, w: spacing * 2, h: lines.h + spacing * 2 },
        cell: {
            x: x - spacing * 0.8,
            y: offset.y + lines.y + (cursor.string - 1) * spacing - spacing * 0.6,
            w: spacing * 1.6,
            h: spacing * 1.2,
        },
    };
}
/**
 * The bar, beat and string under a click, from page coordinates. A click on the tab staff names the nearest beat
 * and string; a click elsewhere on the track's bar names the beat alphaTab finds there, and no string.
 */
function cursorAt(made, score, track, clientX, clientY) {
    const staff = made.score === null ? null : tabStaff(made.score, track);
    const surface = score?.querySelector(".at-surface");
    if (!staff || !surface)
        return null;
    const origin = surface.getBoundingClientRect();
    const x = clientX - origin.left;
    const y = clientY - origin.top;
    const strings = staff.tuning.length;
    for (const [bar, bounds] of tabBars(made, staff)) {
        const lines = bounds.visualBounds;
        const spacing = lines.h / Math.max(1, strings - 1);
        const inside = x >= lines.x && x <= lines.x + lines.w && y >= lines.y - spacing && y <= lines.y + lines.h + spacing;
        if (!inside || bounds.beats.length === 0)
            continue;
        const nearest = bounds.beats.reduce((best, candidate) => Math.abs(candidate.onNotesX - x) < Math.abs(best.onNotesX - x) ? candidate : best);
        const string = Math.min(strings, Math.max(1, Math.round((y - lines.y) / spacing) + 1));
        return { bar: bar.index, beat: nearest.beat.index, string };
    }
    const beat = made.boundsLookup?.getBeatAtPos(x, y);
    return beat && beat.voice.bar.staff === staff && beat.voice.index === 0
        ? { bar: beat.voice.bar.index, beat: beat.index }
        : null;
}
