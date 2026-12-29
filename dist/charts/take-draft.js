/**
 * A recorded take as a draft of the bars it was played over: the take read
 * against the score's meters and tempo (`readTake`), its pitches, and a tab of
 * it as an alphaTab score, with where each of its notes is in the audio and in
 * the draft. The review panel of the notation editor shows it, and reads the
 * take again with each correction (docs/design/take-rhythm.md, "Review").
 */
import { Schema } from "effect";
import { importer, Settings } from "@coderline/alphatab";
import { onsetPitches } from "./onset-pitches.js";
import { barTimeSignature } from "./score-bars.js";
import { TakeFix, takeTab } from "./take-tab.js";
import { BeatGridChoice, readTake } from "./take.js";
/** What a person corrected in the reading of a take. */
export const TakeAdjustments = Schema.Struct({
    /** 16ths to move the whole take. */
    shift: Schema.Finite,
    grids: Schema.Array(BeatGridChoice),
    /** By the note's recorded time, which a shift or another grid does not change. */
    fixes: Schema.ReadonlyMap(Schema.Finite, TakeFix),
});
export const NO_ADJUSTMENTS = { shift: 0, grids: [], fixes: new Map() };
/**
 * The draft of `take`, played over `bars` of `staff`, a stringed staff. `heard`
 * is what `transcribeTake` gives. Null when no note was played after the
 * count-in, or none of `bars` is in the score.
 */
export function draftTake(take, heard, staff, bars, { shift, grids, fixes } = NO_ADJUSTMENTS) {
    const { score } = staff.track;
    const [first, ...rest] = score.masterBars.slice(bars.first, bars.last + 1).map(barTimeSignature);
    const bpm = draftTempo(staff, bars);
    if (first === undefined || bpm === null)
        return null;
    const latencyMs = take.latency.measuredMs;
    const reading = readTake(take.notesMs, {
        bpm,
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
/** The rhythm reader supports one tempo throughout the selected bars. */
export function draftTempo(staff, bars) {
    const { score } = staff.track;
    const opening = score.masterBars[bars.first];
    const previous = score.masterBars.slice(0, bars.first).findLast((bar) => bar.tempoAutomations.length > 0);
    const bpm = opening?.tempoAutomations.findLast((tempo) => tempo.ratioPosition === 0)?.value ??
        previous?.tempoAutomations.at(-1)?.value ??
        score.tempo;
    return score.masterBars
        .slice(bars.first, bars.last + 1)
        .some((bar) => bar.tempoAutomations.some((tempo) => tempo.value !== bpm))
        ? null
        : bpm;
}
