/**
 * The alphaTex scores the synthetic take fixtures are played over
 * (test/fixtures/takes, built by scripts/take-fixtures/run.ts). The page and
 * the builder read the same text, so the fixtures' score files cannot drift
 * from what was rendered and graded.
 */

/** Four bars of eighth notes on the low E string at 120 BPM: a note on every offbeat too. */
export const LINE_TEX = `\\tempo 120 .
\\instrument 27
0.6.8 3.6.8 5.6.8 3.6.8 7.6.8 5.6.8 3.6.8 0.6.8 |
5.6.8 7.6.8 8.6.8 7.6.8 5.6.8 3.6.8 5.6.8 7.6.8 |
10.6.8 8.6.8 7.6.8 8.6.8 10.6.8 8.6.8 7.6.8 5.6.8 |
3.6.8 5.6.8 7.6.8 8.6.8 7.6.8 5.6.8 3.6.8 0.6.8`

/** Four bars at 90 BPM, two strummed half-note chords a bar: Em, G, C, D. */
export const CHORDS_TEX = `\\tempo 90 .
\\instrument 27
(0.6 2.5 2.4 0.3 0.2 0.1).2 (0.6 2.5 2.4 0.3 0.2 0.1).2 |
(3.6 2.5 0.4 0.3 0.2 3.1).2 (3.6 2.5 0.4 0.3 0.2 3.1).2 |
(3.5 2.4 0.3 1.2 0.1).2 (3.5 2.4 0.3 1.2 0.1).2 |
(0.4 2.3 3.2 2.1).2 (0.4 2.3 3.2 2.1).2`

export const SCORES = { line: LINE_TEX, chords: CHORDS_TEX } as const
export type ScoreName = keyof typeof SCORES
