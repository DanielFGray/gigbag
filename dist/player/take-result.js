import { createElement as _createElement } from "react";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Option } from "effect";
import { memo, useMemo, useState } from "react";
import { envelopeDb } from "../click/envelope.js";
import { barsLabel } from "../charts/score-bars.js";
import { pulseWords, takeBars, workOn } from "../charts/take-bars.js";
import { partProps } from "./parts.js";
import { ENVELOPE_KEY, EnvelopePair, LANE_KEY, OnsetLane } from "./take-views.js";
const VIEWS = [
    ["lanes", "Onset lanes"],
    ["envelopes", "Ideal against actual"],
    ["zoom", "Zoomed bar"],
];
/** Where the viewer's last choice of view is kept. */
export const VIEW_KEY = "gigbag.take-view";
/**
 * A take's result: a summary line, the bars to work on, and one of three views
 * of the bars. A long take is costly to draw, so it renders again only when a
 * prop changes: keep `onBar` and `parts` the same between renders.
 */
export const TakeResult = memo(function TakeResult({ score, report, onBar, parts }) {
    const bars = useMemo(() => takeBars(score, report), [score, report]);
    const levels = useMemo(() => envelopeDb(report.envelope), [report]);
    const [view, setView] = useState(rememberedView);
    const choose = (next) => {
        setView(next);
        // A browser that refuses storage forgets the choice; the view still changes.
        Option.liftThrowable(() => localStorage.setItem(VIEW_KEY, next))();
    };
    const chips = workOn(report);
    return (_jsxs("section", { ...partProps(parts, "root"), "aria-label": "Take result", children: [_jsx("p", { ...partProps(parts, "summary"), children: summaryLine(report.whole) }), chips.length > 0 && (_jsxs("div", { ...partProps(parts, "work"), children: ["Work on:", " ", chips.map(({ bar, why }) => {
                        const text = `${barsLabel({ first: bar, last: bar })}: ${why}`;
                        return onBar === undefined ? (_createElement("span", { ...partProps(parts, "chip"), key: bar }, text)) : (_createElement("button", { ...partProps(parts, "chip"), key: bar, type: "button", title: "Loop this bar", onClick: () => onBar(bar) }, text));
                    })] })), _jsx("div", { ...partProps(parts, "views"), role: "group", "aria-label": "View", children: VIEWS.map(([id, label]) => (_createElement("button", { ...partProps(parts, "view"), key: id, type: "button", "aria-pressed": view === id, onClick: () => choose(id) }, label))) }), _jsx("p", { ...partProps(parts, "key"), children: view === "lanes" ? LANE_KEY : view === "envelopes" ? ENVELOPE_KEY : `${LANE_KEY}. ${ENVELOPE_KEY}.` }), view === "zoom" ? (_jsx(ZoomedBar, { bars: bars, levels: levels, parts: parts })) : (bars.map((bar, i) => (_createElement("div", { ...partProps(parts, "bar"), key: i },
                _jsx(BarTitle, { bar: bar }),
                view === "lanes" ? (_jsx(OnsetLane, { bar: bar, parts: parts })) : (_jsx(EnvelopePair, { bar: bar, levels: levels, parts: parts }))))))] }));
});
function ZoomedBar({ bars, levels, parts, }) {
    // The worst bar first: it is the one a player zooms in on.
    const [picked, setPicked] = useState(() => bars.reduce((worst, bar, i) => (troubles(bar) > troubles(bars[worst]) ? i : worst), 0));
    const bar = bars[picked] ?? bars[0];
    if (bar === undefined)
        return null;
    return (_jsxs("div", { ...partProps(parts, "bar"), children: [_jsx("div", { role: "group", "aria-label": "Bar", children: bars.map((each, i) => {
                    const found = troubles(each);
                    const [sign, words] = found === 0 ? ["✓", "fine"] : found < 3 ? ["!", "some off"] : ["!!", "work on it"];
                    return (_createElement("button", { ...partProps(parts, "pick"), key: i, type: "button", "aria-pressed": each === bar, "aria-label": `Bar ${each.bar + 1}, ${words}`, title: words, onClick: () => setPicked(i) },
                        each.bar + 1,
                        " ",
                        sign));
                }) }), _jsx(BarTitle, { bar: bar }), _jsx(OnsetLane, { bar: bar, parts: parts, large: true }), _jsx(EnvelopePair, { bar: bar, levels: levels, parts: parts, large: true })] }));
}
function BarTitle({ bar }) {
    const played = bar.onsets.filter((onset) => onset.playedMs !== null);
    const drift = played.reduce((sum, onset) => sum + onset.driftMs, 0) / Math.max(1, played.length);
    const pulse = pulseWords(drift);
    return _jsx("div", { children: `Bar ${bar.bar + 1}${pulse === undefined ? "" : ` · your ${pulse}`}` });
}
/** The notes of a played bar that want attention. */
const troubles = (bar) => bar.extras.length + bar.onsets.filter((onset) => onset.status === "missed" || onset.grade === "off").length;
/** "62% tight, 25% close, 13% off · 1 missed · 1 extra · on average 12 ms late" */
function summaryLine({ count, bands, missed, extra, notHeard, meanMs }) {
    const percent = (share) => Math.round(share * 100);
    const mean = Math.round(meanMs);
    return [
        count === 0
            ? "No written note was heard"
            : `${percent(bands.tight)}% tight, ${percent(bands.ok) - percent(bands.tight)}% close, ${100 - percent(bands.ok)}% off`,
        `${missed} missed`,
        `${extra} extra`,
        notHeard > 0 ? `${notHeard} legato not heard` : undefined,
        count === 0
            ? undefined
            : mean === 0
                ? "on your pulse on average"
                : `on average ${Math.abs(mean)} ms ${mean < 0 ? "early" : "late"}`,
    ]
        .filter((part) => part !== undefined)
        .join(" · ");
}
/** The stored view; the first one on a server, on a first visit, or when the browser refuses storage. */
function rememberedView() {
    const stored = Option.getOrNull(Option.liftThrowable(() => localStorage.getItem(VIEW_KEY))());
    return VIEWS.find(([id]) => id === stored)?.[0] ?? "lanes";
}
