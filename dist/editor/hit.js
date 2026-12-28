/**
 * What the point (`x`, `y`, in the lookup's coordinates) means in one voice; null outside every
 * system. Between two staves of a system it is the staff whose lines are nearer.
 */
export function hitScore(lookup, x, y, voice = 0) {
    const holds = ({ realBounds }) => x >= realBounds.x && x < realBounds.x + realBounds.w;
    const system = lookup.staffSystems.find(({ realBounds }) => y >= realBounds.y && y < realBounds.y + realBounds.h);
    const distance = ({ staffLines: { firstLineY, lineSpacing, lineCount } }) => Math.max(firstLineY - y, y - (firstLineY + (lineCount - 1) * lineSpacing), 0);
    const bar = system?.bars.find(holds)?.bars.toSorted((a, b) => distance(a) - distance(b))[0];
    if (!bar)
        return null;
    const beats = bar.beats.filter((bounds) => bounds.beat.voice.index === voice);
    const after = beats.find((bounds) => bounds.onNotesX > x);
    const last = beats.at(-1);
    return {
        bar,
        beat: beats.findLast((bounds) => bounds.realBounds.x <= x) ?? beats[0] ?? null,
        ...positionAt(bar.staffLines, y),
        insertAt: after?.beat.index ?? bar.bar.voices[voice]?.beats.length ?? 0,
        cursorX: after?.realBounds.x ?? (last ? last.realBounds.x + last.realBounds.w : bar.realBounds.x),
    };
}
function positionAt({ notation, firstLineY, lineSpacing, lineCount }, y) {
    if (notation === "tab") {
        const line = Math.min(lineCount - 1, Math.max(0, Math.round((y - firstLineY) / lineSpacing)));
        const position = { _tag: "String", string: lineCount - line };
        return { position, y: firstLineY + line * lineSpacing };
    }
    const step = Math.round((y - firstLineY) / (lineSpacing / 2));
    const position = { _tag: "Step", step };
    return { position, y: firstLineY + (step * lineSpacing) / 2 };
}
