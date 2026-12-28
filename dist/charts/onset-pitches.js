import { notesByPlayed, OVERTONE_SEMITONES, SOUNDS_THROUGH_MS } from "./score-pitch.js";
/** An octave overtone is dropped when quieter than this share of the note below it; a played octave is mostly louder. */
const OCTAVE_OVERTONE_SHARE = 0.72;
/**
 * Any other overtone is dropped when quieter than the note below it: the model
 * reads it nearly as loud as its root, and it would rename the chord.
 */
const OVERTONE_SHARE = 1;
/** A note quieter than this share of the onset's loudest is a stray one, at an overtone interval or not. */
const QUIETEST_SHARE = 0.55;
/**
 * The pitches of each onset, or null where no note was heard. `onsetsMs` (in
 * time order) and `notes` must be on the same clock: `transcribeTake` removes
 * the measured latency from its notes, so remove it from the onsets too.
 */
export function onsetPitches(onsetsMs, notes, { singleLine }) {
    const attached = notesByPlayed(onsetsMs, notes);
    return onsetsMs.map((atMs, i) => {
        const own = attached[i].length > 0 ? attached[i] : soundingAt(atMs, onsetsMs[i + 1] ?? Infinity, notes);
        const pitches = filteredPitches(own, singleLine);
        if (pitches.length === 0)
            return null;
        const ends = own.filter((note) => pitches.includes(note.pitch)).map((note) => note.atMs + note.durationMs);
        return {
            pitches,
            shape: pitches.length === 1 ? "single" : pitches.length === 2 ? "two-note" : "chord",
            soundsMs: Math.max(...ends) - atMs,
        };
    });
}
/** Filter the pitches of notes that already belong to one attack. */
export function filteredPitches(notes, singleLine) {
    const loudness = new Map();
    for (const { pitch, amplitude } of notes)
        loudness.set(pitch, Math.max(amplitude, loudness.get(pitch) ?? 0));
    if (loudness.size === 0)
        return [];
    return singleLine ? [loudest(loudness)] : played(loudness);
}
/**
 * The notes held over an onset that no note starts at, each at the pitch its
 * contour has from there to the next onset: the model writes a semitone step,
 * a slur or a repeated note as one note going on.
 */
function soundingAt(atMs, nextMs, notes) {
    return notes
        .filter((note) => note.atMs < atMs && note.atMs + note.durationMs >= atMs + SOUNDS_THROUGH_MS)
        .map((note) => {
        const frameMs = note.durationMs / note.contourCents.length;
        const cents = note.contourCents
            .slice(Math.round((atMs - note.atMs) / frameMs), Math.ceil((nextMs - note.atMs) / frameMs))
            .toSorted((a, b) => a - b);
        return { ...note, pitch: note.pitch + Math.round((cents[Math.floor(cents.length / 2)] ?? 0) / 100) };
    });
}
const loudest = (loudness) => [...loudness].reduce((best, next) => (next[1] > best[1] ? next : best))[0];
/** The pitches that were played rather than heard above or beside another: low to high, each judged against the kept ones below. */
function played(loudness) {
    const floor = QUIETEST_SHARE * Math.max(...loudness.values());
    const kept = [];
    for (const pitch of [...loudness.keys()].toSorted((a, b) => a - b)) {
        const amplitude = loudness.get(pitch);
        if (amplitude < floor)
            continue;
        const overtone = kept.some((base) => {
            const interval = pitch - base;
            if (!OVERTONE_SEMITONES.includes(interval))
                return false;
            return amplitude < (interval % 12 === 0 ? OCTAVE_OVERTONE_SHARE : OVERTONE_SHARE) * loudness.get(base);
        });
        if (!overtone)
            kept.push(pitch);
    }
    return kept;
}
