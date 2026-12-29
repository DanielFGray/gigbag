/**
 * alphaTab under an editor: the API's life, drawing the edited track again after
 * each edit, and where the cursor's slots are on the drawing. Browser only.
 */
import { useEffect, useRef, useState } from "react";
import { AlphaTabApi, LayoutMode, PlayerMode, Settings } from "@coderline/alphatab";
import { alphaTabAssetUrls } from "../index.js";
import { inkFrom } from "../player/ink.js";
import { entryStaff } from "./entry-session.js";
import { hitScore } from "./hit.js";
import { articulationOf, isOnRow } from "./rows.js";
export function useScoreSurface({ host, frame, score, track, rows, edits, configure, }) {
    const api = useRef(null);
    const [renders, setRenders] = useState(0);
    const latest = useRef(configure);
    latest.current = configure;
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
        latest.current?.(settings);
        const made = new AlphaTabApi(element, settings);
        made.postRenderFinished.on(() => setRenders((count) => count + 1));
        api.current = made;
        return () => {
            api.current = null;
            made.destroy();
        };
    }, [host]);
    useEffect(() => {
        api.current?.renderScore(score, [track]);
    }, [score, track, edits]);
    /** The staff as drawn, and the offset of alphaTab's surface in the window. */
    const drawn = () => {
        const made = api.current;
        const surface = host.current?.querySelector(".at-surface");
        const staff = made?.score ? entryStaff(made.score, track) : null;
        if (!made?.boundsLookup || !surface || !staff)
            return null;
        return { lookup: made.boundsLookup, staff, origin: surface.getBoundingClientRect() };
    };
    return {
        renders,
        boxOf({ bar, beat, row }) {
            const now = drawn();
            const outer = frame.current?.getBoundingClientRect();
            const wanted = now?.staff.bars[bar]?.voices[0]?.beats[beat];
            const at = rows[row - 1];
            if (!now || !outer || !wanted || !at)
                return null;
            const bounds = barBounds(now.lookup, wanted.voice.bar);
            const beatBounds = bounds?.beats.find((candidate) => candidate.beat === wanted);
            if (!bounds || !beatBounds)
                return null;
            const { firstLineY, lineSpacing, lineCount } = bounds.staffLines;
            // Drum lines are close together, so a cell there is as large as a tab's.
            const spacing = at._tag === "String" ? lineSpacing : lineSpacing * 1.4;
            const x = now.origin.left - outer.left + beatBounds.onNotesX;
            const top = now.origin.top - outer.top;
            const lineY = at._tag === "String" ? (row - 1) * lineSpacing : (at.articulation.staffLine * lineSpacing) / 2;
            return {
                column: {
                    x: x - spacing,
                    y: top + firstLineY - lineSpacing,
                    w: spacing * 2,
                    h: (lineCount + 1) * lineSpacing,
                },
                cell: { x: x - spacing * 0.8, y: top + firstLineY + lineY - spacing * 0.6, w: spacing * 1.6, h: spacing * 1.2 },
                bar: {
                    x: now.origin.left - outer.left + bounds.realBounds.x,
                    y: top + bounds.realBounds.y,
                    w: bounds.realBounds.w,
                    h: bounds.realBounds.h,
                },
            };
        },
        slotAt(clientX, clientY) {
            const now = drawn();
            if (!now)
                return null;
            const x = clientX - now.origin.left;
            const y = clientY - now.origin.top;
            const hit = hitScore(now.lookup, x, y);
            if (!hit?.beat || hit.bar.bar.staff !== now.staff)
                return null;
            const { beat } = hit.beat;
            // A click on the standard notation of a tab staff names the beat, and no string.
            const onStaff = hit.bar === barBounds(now.lookup, hit.bar.bar);
            return {
                bar: hit.bar.bar.index,
                beat: beat.index,
                row: onStaff ? rowAt(rows, hit.beat, hit.position, x, y) : undefined,
            };
        },
    };
}
/**
 * The bounds of a model bar. A staff that shows standard notation and tab has one
 * for each, and the tab's, which alphaTab draws last, is the one entry works on.
 */
function barBounds(lookup, bar) {
    return lookup.staffSystems
        .flatMap((system) => system.bars.flatMap((masterBar) => masterBar.bars))
        .findLast((bounds) => bounds.bar === bar);
}
/** The row a point names: a string by its line; a drum piece by its note head, else by its line. */
function rowAt(rows, beat, position, x, y) {
    const found = (matches) => {
        const i = rows.findIndex(matches);
        return i === -1 ? undefined : i + 1;
    };
    if (position._tag === "String")
        return found((row) => row._tag === "String" && row.string === position.string);
    const head = beat.notes?.find(({ noteHeadBounds: b }) => {
        const slack = b.h / 2;
        return x >= b.x - slack && x <= b.x + b.w + slack && y >= b.y - slack && y <= b.y + b.h + slack;
    });
    if (head) {
        const id = articulationOf(head.note);
        return found((row) => row._tag === "Piece" && row.articulation.id === id);
    }
    const onLine = (row) => row._tag === "Piece" && row.articulation.staffLine === position.step;
    return found((row) => onLine(row) && beat.beat.notes.some((note) => isOnRow(note, row))) ?? found(onLine);
}
