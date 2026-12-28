/**
 * A recorded take as a draft of the bars it was played over: the take read
 * against the score's meters and tempo (`readTake`), its pitches, and a tab of
 * it as an alphaTab score, with where each of its notes is in the audio and in
 * the draft. The review panel of the notation editor shows it, and reads the
 * take again with each correction (docs/design/take-rhythm.md, "Review").
 */
import { importer, Settings } from "@coderline/alphatab";
import { onsetPitches } from "./onset-pitches.js";
import { barTimeSignature, tempoAtBar } from "./score-bars.js";
import { takeTab } from "./take-tab.js";
import { readTake } from "./take.js";
export const NO_ADJUSTMENTS = { shift: 0, grids: [], fixes: new Map() };
/**
 * The draft of `take`, played over `bars` of `staff`, a stringed staff. `heard`
 * is what `transcribeTake` gives. Null when no note was played after the
 * count-in, or none of `bars` is in the score.
 */
export function draftTake(take, heard, staff, bars, { shift, grids, fixes } = NO_ADJUSTMENTS) {
    const { score } = staff.track;
    const [first, ...rest] = score.masterBars.slice(bars.first, bars.last + 1).map(barTimeSignature);
    if (first === undefined)
        return null;
    const latencyMs = take.latency.measuredMs;
    const reading = readTake(take.notesMs, {
        bpm: tempoAtBar(score.masterBars, bars.first) ?? score.tempo,
        meters: [first, ...rest],
        barCount: rest.length + 1,
        expectedDelayMs: latencyMs ?? take.latency.reportedMs ?? 0,
        shift,
        grids,
    });
    if (reading.staff === null)
        return null;
    const tuning = staff.tuning.toReversed().map((pitch) => pitch + staff.capo);
    // The transcribed notes have the measured latency taken off (`transcribeTake`).
    const onsets = reading.onsetsMs.map((ms) => ms - (latencyMs ?? 0));
    const tab = takeTab(reading, onsetPitches(onsets, heard, { singleLine: false }), tuning, fixes);
    const draft = importer.ScoreLoader.loadAlphaTex(tab.tex, new Settings());
    // Each onset is one struck beat, in order, and the tied beats after it.
    const written = [];
    for (const [bar, { voices }] of draft.tracks[0].staves[0].bars.entries()) {
        for (const { index, notes } of voices[0].beats) {
            if (notes.length === 0)
                continue;
            if (notes.every((note) => note.isTieDestination))
                written.at(-1).push({ bar, beat: index });
            else
                written.push([{ bar, beat: index }]);
        }
    }
    const audioStartMs = ((take.click.startFrame - take.audioStartFrame) / take.sampleRate) * 1000;
    return {
        score: draft,
        tuning,
        reading,
        notes: reading.onsetsMs.map((onsetMs, i) => ({
            onsetMs,
            audioSeconds: (audioStartMs + onsetMs) / 1000,
            shape: tab.shapes[i],
            chord: tab.chords[i],
            beats: written[i],
        })),
    };
}
