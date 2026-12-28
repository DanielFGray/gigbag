import { EMPTY_ENVELOPE } from "./envelope.js";
import { placeHit } from "./timing.js";
export const NEW_TAKE = {
    beat: null,
    device: null,
    level: 0,
    latencyMs: null,
    reportedLatencyMs: null,
    missedClick: false,
    notesMs: [],
    envelope: EMPTY_ENVELOPE,
    dropouts: 0,
    failure: null,
};
export const takeStep = (take, event) => {
    switch (event._tag) {
        case "Beat":
            return { ...take, beat: event.beat };
        case "Listening":
            return { ...take, device: event.device, reportedLatencyMs: event.reportedLatencyMs };
        case "Level":
            return { ...take, level: event.peak };
        case "Envelope":
            return { ...take, envelope: { ...take.envelope, levels: take.envelope.levels + event.levels } };
        case "MeasuredLatency":
            return { ...take, latencyMs: event.latencyMs };
        case "MissedClick":
            return { ...take, missedClick: true };
        case "Note":
            return { ...take, notesMs: [...take.notesMs, event.atMs] };
        case "Dropout":
            return { ...take, dropouts: take.dropouts + 1 };
        case "Failed":
            return { ...take, failure: event.reason };
        // The take keeps no audio and needs no clock plan: the same take comes back, so a hook renders nothing for them.
        case "Started":
        case "Captured":
            return take;
    }
};
/**
 * The take's notes against the click the player heard. Only the measured
 * delay places a note to the millisecond; the browser's estimate is too rough
 * to score with, so a take without a measured delay has no hits.
 */
export const takeHits = (take, bpm, subdivision) => {
    const { latencyMs } = take;
    if (latencyMs === null)
        return [];
    return take.notesMs.map((atMs) => placeHit(atMs - latencyMs, 60_000 / bpm, subdivision));
};
