/**
 * Aligns a take with a score's written onsets (docs/design/score-practice.md,
 * "Timing"): like a diff, in order, following the student. Of all the ways to
 * pair notes with onsets, it takes the cheapest: each pair costs the change in
 * offset from the pair before it (`Chains` says how), and each onset left
 * unplayed and each note left over has a fixed cost. The student starts on the
 * click: the first pair's offset is a change from 0.
 *
 * The listener hears notes that start within MERGE_SECONDS of each other as
 * one (a grace note and its beat, a flam), so those onsets form a group that
 * shares one played note. The note is timed from the onset of the group that
 * changes the offset least.
 */
import { MERGE_SECONDS } from "../click/listener.js";
import { fitDrift } from "./score-drift.js";
import { rhythmLabels } from "./score-rhythm.js";
import { pitchMatcher } from "./score-pitch.js";
/** What an onset left unplayed, or a note left over, costs, in ms of offset change. */
const MISSED_COST_MS = 350;
const EXTRA_COST_MS = 350;
/** A change of offset up to this keeps pace; the listener cannot tell notes this close apart. */
const STEADY_MS = MERGE_SECONDS * 1000;
/**
 * A bigger change is a slip, and costs this on top. Without it one jump costs
 * the same as the same distance in steps, and nothing says where the student
 * lost their place.
 */
const SLIP_COST_MS = 100;
/**
 * The most a change costs, however far: an uncapped cost makes a repeated bar
 * dearer than misreading the rest of the take. It is no less than a missed
 * onset and an extra note, so a stray note is not worth a slip of its own.
 */
const MAX_CHANGE_COST_MS = MISSED_COST_MS + EXTRA_COST_MS;
/** The furthest a note is looked for from its written time. It bounds the work on a long take. */
const MAX_SLIP_MS = 15_000;
/**
 * `played` are the take's notes in time order, on the click's clock after
 * latency, counted like `ScoreOnset.atMs`. `written` is in play order.
 */
export function alignTake(played, written) {
    const playedNotes = played.map((note) => (typeof note === "number" ? { atMs: note } : note));
    const playedMs = playedNotes.map((note) => note.atMs);
    const groups = groupsOf(written);
    const onBeat = new Set(rhythmLabels(written).flatMap((label, i) => (label.place === "on the beat" ? [written[i]] : [])));
    const matches = matchGroups(playedNotes, groups);
    const matched = matches.flatMap((match) => match === undefined
        ? []
        : [
            {
                atMs: match.anchor.atMs,
                offsetMs: playedMs[match.note] - match.anchor.atMs,
                onBeat: onBeat.has(match.anchor),
            },
        ]);
    const slips = matched.filter((note, i) => Math.abs(note.offsetMs - (matched[i - 1]?.offsetMs ?? 0)) > STEADY_MS);
    const drift = fitDrift(matched.filter((note) => note.onBeat), slips.map((note) => note.atMs));
    const aligned = new Map(groups.flatMap((group, g) => {
        const match = matches[g];
        const note = match === undefined ? null : playedMs[match.note];
        const nextMs = groups[g + 1]?.[0].atMs ?? Infinity;
        return group.map((onset) => {
            const fromMs = (match?.anchor ?? onset).atMs;
            const offsetMs = note === null ? null : note - fromMs;
            const driftMs = drift(fromMs);
            return [
                onset,
                {
                    written: onset,
                    status: note !== null ? "played" : onset.legato ? "not heard" : "missed",
                    playedMs: note,
                    offsetMs,
                    driftMs,
                    placementMs: offsetMs === null ? null : offsetMs - driftMs,
                    gapMs: nextMs - fromMs,
                },
            ];
        });
    }));
    const used = new Set(matches.map((match) => match?.note));
    return { onsets: written.map((onset) => aligned.get(onset)), extra: playedMs.filter((_, j) => !used.has(j)) };
}
/** Onsets that the listener hears as one note: each within MERGE_SECONDS of the group's first. */
function groupsOf(written) {
    const groups = [];
    for (const onset of [...written].sort((a, b) => a.atMs - b.atMs)) {
        const last = groups.at(-1);
        if (last === undefined || onset.atMs - last[0].atMs >= MERGE_SECONDS * 1000)
            groups.push([onset]);
        else
            last.push(onset);
    }
    return groups;
}
/**
 * The cheapest chain of pairs, as each group's match. A take with no pairs
 * costs every group and every note; a pair saves what its group and its note
 * would have cost, and pays the change in offset from the pair before it.
 */
function matchGroups(notes, groups) {
    const playedMs = notes.map((note) => note.atMs);
    const pitchCosts = groups.map(pitchMatcher);
    const notesNear = groups.map((group) => group.map((anchor) => {
        const from = firstAtLeast(playedMs, anchor.atMs - MAX_SLIP_MS);
        const to = firstAtLeast(playedMs, anchor.atMs + MAX_SLIP_MS);
        return { anchor, from, to };
    }));
    const chains = new Chains(playedMs.length + 1);
    for (const near of notesNear)
        for (const { anchor, from, to } of near)
            for (let note = from; note < to; note++)
                chains.expect(note + 1, playedMs[note] - anchor.atMs);
    // Position 0 is the start of the take, on the click; note j is at position j + 1.
    chains.expect(0, 0);
    chains.ready();
    chains.add(0, 0, 0, undefined);
    let best;
    notesNear.forEach((near, group) => {
        const saved = (groups[group].every((onset) => onset.legato) ? 0 : MISSED_COST_MS) + EXTRA_COST_MS;
        // Added only once the whole group is scored, so that no chain pairs one group twice.
        const pairs = [];
        for (const { anchor, from, to } of near)
            for (let note = from; note < to; note++) {
                const { cost, before } = chains.cheapest(note + 1, playedMs[note] - anchor.atMs);
                const pitchCost = pitchCosts[group](notes[note].pitches);
                pairs.push({ group, note, anchor, value: cost - saved + pitchCost, before });
            }
        for (const pair of pairs) {
            chains.add(pair.note + 1, playedMs[pair.note] - pair.anchor.atMs, pair.value, pair);
            if (pair.value < (best?.value ?? 0))
                best = pair;
        }
    });
    const matches = Array(groups.length);
    for (let pair = best; pair !== undefined; pair = pair.before)
        matches[pair.group] = pair;
    return matches;
}
/** The first index of `sorted` whose value is at least `value`. */
const firstAtLeast = (sorted, value) => firstWhere(sorted, (v) => v >= value);
/** The first index of `sorted` whose value is more than `value`. */
const firstAbove = (sorted, value) => firstWhere(sorted, (v) => v > value);
/** The first index where `reached` holds, which it then does for every later value. */
function firstWhere(sorted, reached) {
    let low = 0;
    let high = sorted.length;
    while (low < high) {
        const mid = (low + high) >> 1;
        if (reached(sorted[mid]))
            high = mid;
        else
            low = mid + 1;
    }
    return low;
}
const NO_LINK = { cost: Infinity, before: undefined };
const cheaper = (a, b) => (b.cost < a.cost ? b : a);
const plus = (link, cost) => ({ cost: link.cost + cost, before: link.before });
/**
 * The chains so far, asked for the cheapest one to continue: of those ending
 * before `position`, the least value plus the cost of changing to `offsetMs`:
 * the change itself up to STEADY_MS, past that the change and SLIP_COST_MS, and
 * never more than MAX_CHANGE_COST_MS.
 *
 * Trying every earlier pair would take the square of the pairs, so this is a
 * Fenwick tree over positions. Every node holds its least value, for a change
 * at the highest cost, and two min segment trees over offsets: one read for
 * the chains below the asked offset, and one for those above. Every offset
 * that will be added must be named to `expect` before `ready`.
 */
class Chains {
    size;
    offsets;
    anywhere;
    below = [];
    above = [];
    constructor(size) {
        this.size = size;
        this.offsets = Array.from({ length: size + 1 }, () => []);
        this.anywhere = Array(size + 1).fill(NO_LINK);
    }
    expect(position, offsetMs) {
        for (let node = position + 1; node <= this.size; node += node & -node)
            this.offsets[node].push(offsetMs);
    }
    ready() {
        for (const offsets of this.offsets)
            offsets.sort((a, b) => a - b);
        this.below = this.offsets.map((offsets) => new MinTree(offsets.length));
        this.above = this.offsets.map((offsets) => new MinTree(offsets.length));
    }
    add(position, offsetMs, value, before) {
        for (let node = position + 1; node <= this.size; node += node & -node) {
            const rank = firstAtLeast(this.offsets[node], offsetMs);
            this.anywhere[node] = cheaper(this.anywhere[node], { cost: value, before });
            this.below[node].lower(rank, { cost: value - offsetMs, before });
            this.above[node].lower(rank, { cost: value + offsetMs, before });
        }
    }
    cheapest(position, offsetMs) {
        let best = NO_LINK;
        for (let node = position; node > 0; node -= node & -node) {
            const offsets = this.offsets[node];
            const below = this.below[node];
            const above = this.above[node];
            const rank = firstAtLeast(offsets, offsetMs);
            const steadyFrom = firstAtLeast(offsets, offsetMs - STEADY_MS);
            const steadyTo = firstAbove(offsets, offsetMs + STEADY_MS);
            // Any chain at the highest cost, any at the price of a slip, then the chains that keep pace.
            best = cheaper(best, plus(this.anywhere[node], MAX_CHANGE_COST_MS));
            best = cheaper(best, plus(below.least(0, rank), offsetMs + SLIP_COST_MS));
            best = cheaper(best, plus(above.least(rank, offsets.length), SLIP_COST_MS - offsetMs));
            best = cheaper(best, plus(below.least(steadyFrom, rank), offsetMs));
            best = cheaper(best, plus(above.least(rank, steadyTo), -offsetMs));
        }
        return best;
    }
}
/** The cheapest link in any range of slots, as slots are lowered: a segment tree. */
class MinTree {
    size;
    links;
    constructor(size) {
        this.size = size;
        this.links = Array(2 * size).fill(NO_LINK);
    }
    lower(slot, link) {
        for (let i = slot + this.size; i > 0; i >>= 1)
            this.links[i] = cheaper(this.links[i], link);
    }
    /** Over the slots from `from` up to `to`, which is left out. */
    least(from, to) {
        let best = NO_LINK;
        for (let low = from + this.size, high = to + this.size; low < high; low >>= 1, high >>= 1) {
            if (low & 1)
                best = cheaper(best, this.links[low++]);
            if (high & 1)
                best = cheaper(best, this.links[--high]);
        }
        return best;
    }
}
