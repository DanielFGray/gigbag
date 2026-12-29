import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * A take under review: the draft of its bars as tab beside a player for its
 * audio, the playing note highlighted and unsure beats flagged, with the
 * corrections (shift, a beat's grid, a chord's name, a shape) and a button to
 * accept each bar into the score. Each correction reads the take again
 * (`draftTake`). Browser only.
 */
import { Effect, Fiber, Schema } from "effect";
import { useEffect, useMemo, useRef, useState } from "react";
import { model } from "@coderline/alphatab";
import { draftTake, draftTempo } from "../charts/take-draft.js";
import { transcribeTake } from "../charts/take-pitch.js";
import { partProps } from "../player/parts.js";
import { copyBar } from "./commands.js";
import { placed } from "./placed.js";
import { rowsOf } from "./rows.js";
import { useScoreSurface } from "./use-score-surface.js";
const GRID_NAMES = {
    "16ths": "16ths",
    "beat-3": "Triplets",
    "beat-5": "Quintuplets",
    "beat-6": "Sextuplets",
    "bar-3": "Three over the bar",
    "bar-5": "Five over the bar",
};
class TranscribeError extends Schema.TaggedError()("TranscribeError", { cause: Schema.Defect() }) {
}
/** A note counts as playing this early, as the audio's clock lags what is heard. */
const EARLY_SECONDS = 0.03;
export function TakeReview(props) {
    const { take, staff, parts, onClose, onDelete, onRecordAgain, onAccept, configure } = props;
    const transcribe = useRef(props.transcribe);
    transcribe.current = props.transcribe;
    /** The pitches heard in the take, or why they could not be. */
    const { heard, adjustments, selectedMs } = take.review;
    const [failed, setFailed] = useState(false);
    const onReview = useRef(props.onReview);
    onReview.current = props.onReview;
    const [progress, setProgress] = useState(0);
    const [attempt, setAttempt] = useState(0);
    /** Where the audio last passed a note's start, so that playing renders once a note. */
    const [seconds, setSeconds] = useState(0);
    const [said, setSaid] = useState(null);
    const [url, setUrl] = useState();
    const audio = useRef(null);
    const frame = useRef(0);
    useEffect(() => {
        const made = URL.createObjectURL(take.recorded.audio);
        setUrl(made);
        return () => URL.revokeObjectURL(made);
    }, [take.recorded]);
    useEffect(() => {
        if (heard !== null)
            return;
        setFailed(false);
        setProgress(0);
        const fiber = Effect.runFork(Effect.tryPromise({
            try: () => transcribeTake(take.recorded, { ...transcribe.current, onProgress: setProgress }),
            catch: (cause) => new TranscribeError({ cause }),
        }).pipe(Effect.tapError((error) => Effect.logWarning("The take's pitch could not be read", error)), Effect.match({ onSuccess: (heard) => onReview.current({ heard }), onFailure: () => setFailed(true) })));
        return () => void Effect.runFork(Fiber.interrupt(fiber));
    }, [take.recorded, attempt, heard]);
    const draft = useMemo(() => (heard === null ? null : draftTake(take.recorded, heard, staff, take.bars, adjustments)), [take.recorded, take.bars, staff, heard, adjustments]);
    const notes = draft?.notes ?? [];
    const notesRef = useRef(notes);
    notesRef.current = notes;
    // `timeupdate` comes a few times a second, too seldom to follow 16ths.
    const follow = () => {
        cancelAnimationFrame(frame.current);
        const element = audio.current;
        if (!element)
            return;
        const reached = element.currentTime + EARLY_SECONDS;
        setSeconds(notesRef.current.findLast((note) => note.audioSeconds <= reached)?.audioSeconds ?? 0);
        if (!element.paused)
            frame.current = requestAnimationFrame(follow);
    };
    useEffect(() => () => cancelAnimationFrame(frame.current), []);
    const playing = seconds > 0 ? notes.findLastIndex((note) => note.audioSeconds <= seconds) : -1;
    const chosen = Math.max(0, notes.findIndex((note) => note.onsetMs === selectedMs));
    const note = notes[chosen];
    const adjust = (next) => {
        setSaid(null);
        props.onReview({ adjustments: { ...adjustments, ...next } });
    };
    const fix = (onsetMs, change) => adjust({ fixes: new Map(adjustments.fixes).set(onsetMs, { ...adjustments.fixes.get(onsetMs), ...change }) });
    const select = (index) => {
        const next = notes[index];
        if (!next)
            return;
        props.onReview({ selectedMs: next.onsetMs });
        if (audio.current)
            audio.current.currentTime = next.audioSeconds;
    };
    const button = (name, act, disabled = false) => (_jsx("button", { ...partProps(parts, "review-button"), type: "button", disabled: disabled, onClick: act, children: name }));
    const accept = (index) => {
        const bar = take.bars.first + index;
        onAccept(bar, copyBar(draft.score.tracks[0].staves[0].bars[index]));
        setSaid(`Bar ${bar + 1} written to the score. Undo takes it back.`);
    };
    /** Why a bar of the draft cannot go into the score as it now is, or null. */
    const refusal = (index) => {
        const bar = take.bars.first + index;
        const master = staff.track.score.masterBars[bar];
        const drafted = draft.score.masterBars[index];
        if (!master)
            return `Bar ${bar + 1} is no longer in the score.`;
        const same = master.timeSignatureNumerator === drafted.timeSignatureNumerator &&
            master.timeSignatureDenominator === drafted.timeSignatureDenominator;
        return same
            ? null
            : `Bar ${bar + 1} is now in ${master.timeSignatureNumerator}/${master.timeSignatureDenominator}; record it again.`;
    };
    const unsure = draft?.reading.unsureBeats ?? [];
    const noteIn = (bar, start, length) => notes.findIndex((each) => {
        const [first] = each.beats;
        if (first?.bar !== bar)
            return false;
        const at = draft.score.tracks[0].staves[0].bars[bar].voices[0].beats[first.beat].playbackStart;
        return at >= start && at < start + length;
    });
    return (_jsxs("section", { ...partProps(parts, "review"), "aria-label": "Take review", children: [_jsxs("div", { ...partProps(parts, "review-bar"), style: { position: "relative", paddingRight: 52 }, children: [_jsxs("strong", { children: ["Take of ", take.bars.first === take.bars.last ? "bar " : "bars ", take.bars.first + 1, take.bars.first === take.bars.last ? "" : `–${take.bars.last + 1}`] }), onRecordAgain ? button("Record again", onRecordAgain) : null, button("Delete take", () => {
                        if (window.confirm("Delete this take and its audio?"))
                            onDelete();
                    }), _jsx("button", { ...partProps(parts, "review-button"), type: "button", "aria-label": "Close review", title: "Close review", style: { position: "absolute", top: 0, right: 0 }, onClick: onClose, children: "\u2715" })] }), _jsx("audio", { ...partProps(parts, "review-audio"), ref: audio, controls: true, src: url, "aria-label": "The take's audio", onPlay: follow, onPause: follow, onSeeked: follow, onTimeUpdate: follow }), failed ? (_jsxs("p", { ...partProps(parts, "review-status"), role: "alert", children: ["The take's pitches could not be read. ", button("Try again", () => setAttempt((count) => count + 1))] })) : heard === null ? (_jsxs("p", { ...partProps(parts, "review-status"), role: "status", children: ["Listening back to the take\u2026 ", Math.round(progress * 100), "%"] })) : draftTempo(staff, take.bars) === null ? (_jsx("p", { ...partProps(parts, "review-status"), role: "alert", children: "These bars change tempo. Record a section at one tempo to review its notation." })) : draft === null ? (_jsx("p", { ...partProps(parts, "review-status"), role: "alert", children: "No note was heard after the count-in in these bars. Record the take again, closer to the mic." })) : (_jsxs(_Fragment, { children: [_jsxs("div", { ...partProps(parts, "review-bar"), role: "group", "aria-label": "Move the whole take", children: [button("16th earlier", () => adjust({ shift: adjustments.shift - 1 })), button("16th later", () => adjust({ shift: adjustments.shift + 1 }))] }), _jsxs("ul", { ...partProps(parts, "review-flags"), children: [unsure.map(({ bar, beat }) => {
                                const read = draft.reading.beats.find((each) => each.bar === bar && each.beat === beat);
                                const at = noteIn(bar, read.start, read.length);
                                const words = `Unsure rhythm: bar ${take.bars.first + bar + 1}, beat ${beat + 1}`;
                                return _jsx("li", { children: at === -1 ? words : button(words, () => select(at)) }, `${bar}:${beat}`);
                            }), draft.reading.driftingBars.map(({ bar, drift }) => (_jsxs("li", { children: ["Bar ", take.bars.first + bar + 1, " sits ", drift > 0 ? "late" : "early", " of the grid."] }, bar))), draft.reading.outside === 0 ? null : (_jsxs("li", { children: [draft.reading.outside === 1 ? "1 note falls" : `${draft.reading.outside} notes fall`, " outside these bars and ", draft.reading.outside === 1 ? "is" : "are", " left out."] }))] }), _jsx(DraftScore, { draft: draft, playing: notes[playing]?.beats ?? [], selected: note?.beats ?? [], configure: configure, parts: parts, onSelect: (beat) => select(notes.findIndex((n) => n.beats.some((b) => b.bar === beat.bar && b.beat === beat.beat))) }), note === undefined ? null : (_jsx(NoteFixes, { draft: draft, index: chosen, firstBar: take.bars.first, parts: parts, onSelect: select, onFix: (change) => fix(note.onsetMs, change), onGrid: (bar, beat, grid) => adjust({
                            grids: [...adjustments.grids.filter((g) => g.bar !== bar || g.beat !== beat), { bar, beat, grid }],
                        }) })), _jsx("div", { ...partProps(parts, "review-bar"), role: "group", "aria-label": "Accept bars", children: draft.score.masterBars.map((_, i) => (_jsxs("span", { children: [button(`Accept bar ${take.bars.first + i + 1}`, () => accept(i), refusal(i) !== null), refusal(i) === null ? null : _jsxs("small", { children: [" ", refusal(i)] })] }, i))) }), said === null ? null : (_jsx("p", { ...partProps(parts, "review-status"), role: "status", children: said }))] }))] }));
}
/** The draft drawn as tab, with the playing and selected notes and the unsure beats marked over it. */
function DraftScore({ draft, playing, selected, configure, parts, onSelect, }) {
    const host = useRef(null);
    const frame = useRef(null);
    const staff = draft.score.tracks[0].staves[0];
    const rows = useMemo(() => rowsOf(staff), [staff]);
    const surface = useScoreSurface({ host, frame, score: draft.score, track: 0, rows, edits: 0, configure });
    const [marks, setMarks] = useState([]);
    const unsure = draft.reading.unsureBeats.flatMap(({ bar, beat }) => {
        const read = draft.reading.beats.find((each) => each.bar === bar && each.beat === beat);
        return staff.bars[bar].voices[0].beats.flatMap(({ index, playbackStart }) => playbackStart >= read.start && playbackStart < read.start + read.length ? [{ bar, beat: index }] : []);
    });
    const wanted = JSON.stringify({ unsure, selected, playing });
    useEffect(() => {
        const cells = { unsure, selected, playing };
        setMarks(["unsure", "selected", "playing"].flatMap((slot) => cells[slot].flatMap(({ bar, beat }) => {
            const box = surface.boxOf({ bar, beat, row: 1 });
            return box ? [{ slot, box: box.column }] : [];
        })));
    }, [surface.renders, wanted]);
    return (_jsxs("div", { ...partProps(parts, "review-draft"), ref: frame, style: { position: "relative" }, onPointerUpCapture: (event) => {
            const at = surface.slotAt(event.clientX, event.clientY);
            if (at)
                onSelect(at);
        }, children: [_jsx("div", { ...partProps(parts, "review-score"), ref: host, style: { isolation: "isolate" } }), marks.map(({ slot, box }, i) => (_jsx("div", { ...partProps(parts, slot), "aria-hidden": true, style: { ...placed(box), pointerEvents: "none" } }, i)))] }));
}
/** A text field's value; these forms hold no file field. */
const text = (form, name) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
};
/** What can be corrected on one note: its chord's name, its strings and frets, and the grid of its beat. */
function NoteFixes({ draft, index, firstBar, parts, onSelect, onFix, onGrid, }) {
    const note = draft.notes[index];
    const [at] = note.beats;
    const start = draft.score.tracks[0].staves[0].bars[at.bar].voices[0].beats[at.beat].playbackStart;
    const beat = draft.reading.beats.find((each) => each.bar === at.bar && start >= each.start && start < each.start + each.length);
    // Highest string first, as tab is drawn.
    const strings = draft.tuning.map((pitch, string) => ({ pitch, string })).toReversed();
    const submit = (act) => (event) => {
        event.preventDefault();
        act(new FormData(event.currentTarget));
    };
    const submitButton = (name) => (_jsx("button", { ...partProps(parts, "review-button"), type: "submit", children: name }));
    // `aria-disabled`, as `disabled` would drop the keyboard's focus on reaching the first or last note.
    const step = (name, to) => {
        const past = to < 0 || to >= draft.notes.length;
        return (_jsx("button", { ...partProps(parts, "review-button"), type: "button", "aria-disabled": past, onClick: past ? undefined : () => onSelect(to), children: name }));
    };
    return (_jsxs("div", { ...partProps(parts, "review-note"), children: [_jsxs("div", { ...partProps(parts, "review-bar"), children: [step("Previous note", index - 1), _jsxs("span", { children: ["Note ", index + 1, " of ", draft.notes.length, ", bar ", firstBar + at.bar + 1, note.chord === null ? "" : `, ${note.chord}`] }), step("Next note", index + 1)] }), _jsxs("form", { ...partProps(parts, "review-bar"), onSubmit: submit((form) => onFix({ chord: text(form, "chord").trim() || null })), children: [_jsxs("label", { children: ["Chord", " ", _jsx("input", { name: "chord", defaultValue: note.chord ?? "", size: 8 }, JSON.stringify([note.onsetMs, note.chord]))] }), submitButton("Rename chord")] }), _jsxs("form", { ...partProps(parts, "review-bar"), "aria-label": "Shape", onSubmit: submit((form) => onFix({
                    shape: strings
                        .flatMap(({ string }) => {
                        const fret = text(form, `string-${string}`);
                        return fret === "" ? [] : [{ string, fret: Number(fret) }];
                    })
                        .toReversed(),
                })), children: [_jsx("div", { style: { display: "grid", gridTemplateColumns: "repeat(3, auto)", gap: 8 }, children: strings.map(({ pitch, string }) => (_jsxs("label", { children: [model.Tuning.getTextForTuning(pitch, false), " ", _jsx("input", { name: `string-${string}`, "aria-label": `Fret on the ${model.Tuning.getTextForTuning(pitch, true)} string`, type: "number", min: 0, max: 24, step: 1, defaultValue: note.shape.find((p) => p.string === string)?.fret ?? "", style: { width: "3.5em" } }, JSON.stringify([note.onsetMs, note.shape]))] }, string))) }), submitButton("Set shape")] }), beat === undefined || beat.grids.length < 2 ? null : (_jsxs("label", { ...partProps(parts, "review-bar"), children: ["Grid of beat ", beat.beat + 1, " ", _jsx("select", { "aria-label": `Grid of beat ${beat.beat + 1}`, value: beat.grid, onChange: (event) => {
                            const grid = beat.grids.find((each) => each === event.target.value);
                            if (grid)
                                onGrid(beat.bar, beat.beat, grid);
                        }, children: (beat.grids.some((grid) => grid === beat.grid) ? beat.grids : [beat.grid, ...beat.grids]).map((grid) => (_jsx("option", { value: grid, disabled: grid === "bar-3" || grid === "bar-5", children: GRID_NAMES[grid] }, grid))) })] }))] }));
}
