# Synthetic take fixtures

Saved `ScoreTakeReport`s with known timing errors, for comparing timing
views without a microphone. Each `<take>.report.json` is the report the real
pipeline graded — `ScorePractice` in Chromium through the fake microphone, the
practice e2e's click and latency model — over the score named by its
`<take>.note.json`, which also carries the note of the errors put in on
purpose. `line.atex` and `chords.atex` are the scores. The take audio is not
kept: the builder renders it again from the scores.

Rebuild with:

    bun scripts/take-fixtures/run.ts <soundfont.sf2> [take ...]

Pass GeneralUser GS for the line takes. The builder always uses alphaTab’s
bundled Sonivox for the chord take (see ATTRIBUTIONS.md). Each note includes
the score digest, so a pitch edit also requires rebuilding every take over
that score. The builder
needs /usr/bin/chromium, or `CHROMIUM=<path>`. The build checks each report
against its intended errors (`scripts/take-fixtures/checks.ts`) before saving,
and `src/charts/take-fixtures.test.ts` checks the committed ones.
