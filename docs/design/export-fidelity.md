# Export fidelity

Saving a score goes through the exporter of the alphaTab fork: GP7 for an uploaded Guitar Pro score, alphaTex for gigbag-native material. A save must not change what the score plays.

## The check

`bun scripts/checkRoundTrip.ts <file or folder>...` loads each Guitar Pro file, exports it, reloads the export and compares the MIDI events that alphaTab generates from both scores. It compares event lists, not MIDI file bytes, because a version 1 MIDI file cannot hold a bend of a single note.

It fails when a GP6 or GP7 file changes through GP7 export, or when any file changes through alphaTex. A GP3 to GP5 file may change through GP7 export, because GP7 is not its format. `--alphatab <path to alphaTab.mjs>` checks a fork build before it is released, and `--show` prints the events that differ.

Run it over a folder of real scores before each fork release. The repository holds no such folder, so no test runs it.

## What the fork adds to alphaTex

From `1.9.0-dfg.4`, so that a reload plays the same:

- `\track { midiChannel 3 4 }`: the primary and secondary MIDI channel, written when they differ from the ones the importer assigns by itself.
- `r { empty }`: a placeholder beat that shows no rest. It holds changes such as a volume in an otherwise empty bar, and keeps an empty last bar.
- `\articulation "Unnamed 25" 25`: a percussion key that has no articulation.

A GP3 to GP5 file keeps one tempo at each position, the last one, which is the one playback uses.
