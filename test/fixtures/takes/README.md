# Synthetic take fixtures

Eight saved `ScoreTakeReport`s with known timing errors, for comparing timing
views without a microphone. Each `<take>.report.json` is the report the real
pipeline graded — `ScorePractice` in Chromium through the fake microphone, the
practice e2e's click and latency model — over the score named by its
`<take>.note.json`, which also carries the note of the errors put in on
purpose. `line.atex` and `chords.atex` are the scores. The take audio is not
kept: the builder renders it again from the scores.

The takes, after `scripts/take-fixtures/takes.ts`: clean; rushed (every note
40 ms early — a constant shift is the student's pulse, so the report says the
pulse rushed ~40 ms with placements near 0); dragged (40 ms late); speed-up
(about 1.1% fast, a ramp that reads as drift); lost-place (bar 3 skipped, the
student rejoining the click on bar 4); offbeats early and late (±40 ms on the
offbeats only, so the error stays in placements); and a strummed-chords take
(every strum 30 ms late).

Rebuild with:

    bun scripts/take-fixtures/run.ts <soundfont.sf2> [take ...]

GeneralUser GS was used for the committed fixtures (see ATTRIBUTIONS.md). It
needs /usr/bin/chromium, or `CHROMIUM=<path>`. The build checks each report
against its intended errors (`scripts/take-fixtures/checks.ts`) before saving,
and `src/charts/take-fixtures.test.ts` checks the committed ones.
