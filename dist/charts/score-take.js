import { tolerance } from "../click/timing.js";
import { alignTake } from "./score-align.js";
import { scoreOnsets } from "./score-onsets.js";
import { attachPitches, gradePitch } from "./score-pitch.js";
import { scoreTakeReport } from "./score-report.js";
import { rhythmLabels } from "./score-rhythm.js";
/**
 * The report of `take` played over `run` of `score`. With `pitches`, the take's
 * transcribed notes on the click's clock after latency (`transcribeTake`),
 * pitch helps the alignment and each onset gets a pitch grade; without them the
 * report is timing only. A drum track is graded for timing only either way.
 */
export function gradeTake(score, run, take, pitches) {
    const written = scoreOnsets(score, run);
    const playedMs = take.notesMs.map((atMs) => atMs - take.latencyMs);
    const heard = score.tracks[run.track]?.isPercussion ? undefined : pitches;
    const alignment = alignTake(heard === undefined ? playedMs : attachPitches(playedMs, heard), written);
    // The whole piece is labelled, so that a run's first note keeps the figure the score puts it in.
    const piece = scoreOnsets(score, { track: run.track, speed: run.speed });
    const labels = new Map(rhythmLabels(piece).map((label, i) => [piece[i].tick, label]));
    // A run that leaves a repeat early plays nothing the whole piece does not, so every tick has its label.
    return scoreTakeReport(alignment, written.map((onset) => labels.get(onset.tick)), tolerance, {
        envelope: take.envelope,
        run,
        ...(heard === undefined ? {} : { pitch: gradePitch(alignment, heard) }),
    });
}
