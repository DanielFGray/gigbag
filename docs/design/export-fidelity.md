# Export fidelity

Saving a score goes through the exporter of the alphaTab fork: GP7 for an uploaded Guitar Pro score, alphaTex for gigbag-native material. A save must not change what the score plays.

## The check

`bun scripts/checkRoundTrip.ts <file or folder>...` loads each Guitar Pro file, exports it, reloads the export and compares the MIDI events that alphaTab generates from both scores. It compares event lists, not MIDI file bytes, because a version 1 MIDI file cannot hold a bend of a single note.

It fails when a GP6 or GP7 file changes through GP7 export, or when any file changes through alphaTex. A GP3 to GP5 file may change through GP7 export, because GP7 is not its format. `--alphatab <path to alphaTab.mjs>` checks a fork build before it is released, and `--show` prints the events that differ.

Run it over a folder of real scores before each fork release. The repository holds no such folder, so no test runs it.

A round trip loads both sides with one build, so it cannot see a loader that drops data. Also pass `--against <alphaTab.mjs of the previous release>`, and account for each kind of difference it lists. These differences do not fail the check.

## What the fork adds to alphaTex

From `1.9.0-dfg.4`, so that a reload plays the same:

- `\track { midiChannel 3 4 }`: the primary and secondary MIDI channel, written when they differ from the ones the importer assigns by itself.
- `r { empty }`: a placeholder beat that shows no rest. It holds changes such as a volume in an otherwise empty bar, and keeps an empty last bar.
- `\articulation "Unnamed 25" 25`: a percussion key that has no articulation.

From `1.9.0-dfg.8`, so that a reload keeps what a Guitar Pro 7 save writes:

- `\tempo (120 linear)`: a tempo change that alphaTab marks linear. A quoted `"linear"` is a label. The flag changes no MIDI event, so the check does not see it; a test in the fork and one in `src/editor/score-io.test.ts` cover it.

## What the fork changes at load

Both change what a file plays, compared with `1.9.0-dfg.3`:

- A GP3 to GP5 file keeps one tempo at each position, the last one. Before, the importer added the header tempo after the tempo of the first beat, so playback started at the header tempo. A file whose two tempos differ now starts at the tempo of its first beat, and shows that tempo. Reason: alphaTex holds one tempo at a position, so a reload could not play the same.
- A tied percussion note finds its origin on the same string of an earlier beat, as a fretted note does. Before, it matched by its place among the notes of the previous beat, so a tie could end a different drum, or find no origin and sound again. Reason: a GP7 round trip changes that order, and the tied note sounded a second time.

In alphaTex, `\instrument percussion` now sets program 0, so the track no longer also plays program 25, the default of a new track.
