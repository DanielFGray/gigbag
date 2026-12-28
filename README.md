# gigbag.js

Browser music tools shared by dfg.codes, dfg.rocks and setlist.

| Import                                 | What it holds                                                                                                                                                                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gigbag.js`                            | alphaTab asset URLs and settings helpers                                                                                                                                                                                                                      |
| `gigbag.js/vite`                       | the Vite plugin that serves alphaTab's fonts, sound font and script                                                                                                                                                                                           |
| `gigbag.js/react`                      | `StaticScoreFrame`: shows the static score until the player has drawn, and always in print                                                                                                                                                                    |
| `gigbag.js/player/*`                   | the score player: the `useScorePlayer` hook (load, play, seek, speed trainer, tracks and mixer) and its controls                                                                                                                                              |
| `gigbag.js/render`, `gigbag.js/static` | a score as static SVG, on the server or in the browser, with its HTML and print CSS                                                                                                                                                                           |
| `gigbag.js/charts/*`                   | chord charts: ChordPro documents, transposition, voicings, numerals, phrases, recorded takes, a score's notes in time (`score-onsets`)                                                                                                                        |
| `gigbag.js/click/*`                    | a click track that listens on the mic and scores how far each note lands from the beat: the `useClickTrack` hook, its controls (`controls`) and readouts (`readouts`), and `pairing`, which scores a take against written notes such as `charts/score-onsets` |
| `gigbag.js/editor/*`                   | a tab editor worked from the keyboard (`TabEditor` in `tab-editor`), and the edits it makes on alphaTex text (`tab-edit`, `tab-history`, `tab-keys`)                                                                                                          |
| `bunx gigbag patch`                    | writes the shared alphaTab patch into an app (see AGENTS.md)                                                                                                                                                                                                  |

Score practice (a take graded against a score for timing and pitch) is designed in [docs/design/score-practice.md](docs/design/score-practice.md).

## Install

Apps install the kit as a git dependency on a tag (`"gigbag.js": "git+…#vX.Y.Z"`), so container builds see it like any other package. For local work across both repos, `bun link gigbag.js` (without `--save`) in the app replaces the installed copy with a symlink until the next install.

`gigbag.js/click/engine` loads its audio worklet from `/gigbag/capture-worklet.js`, a file the `gigbag.js/vite` plugin serves in development and emits in a build. A page that sets a Content-Security-Policy needs nothing beyond `script-src 'self'`: a worklet falls under `script-src`, not `worker-src`, and a same-origin file is covered by `'self'`.

## Score player

`useScorePlayer` returns `state` without the playback position, and the position apart from it as `position`. alphaTab reports the position about every 10 ms while a score plays, so read it only in the component that shows it: pass `position` to `SeekBar`, or call `usePositionMs(position)` (`gigbag.js/player/position`). The component that calls the hook then renders only when the rest of the state changes. `bun run e2e:player` checks this in Chromium with real playback.

## Tab editor

`TabEditor` (`gigbag.js/editor/tab-editor`) edits one guitar track of an alphaTex score. Digits write frets on the cursor's string (two quick digits make 10 to 30), the arrows move between beats and strings, `+` and `-` change the note value, and letters add techniques; the editor's Keys list holds the rest. A click on the tab puts the cursor on that beat and string. Moving past a bar's last beat adds a rest of the same length, and past a full last bar starts a new bar. A bar whose beats do not add up is marked and kept.

The text is the only document. Each edit reads it into alphaTab's score model, changes that, and writes it back with alphaTab's own alphaTex exporter, so other tracks and anything else alphaTab reads are kept. The first change rewrites the text in the exporter's layout. `onChange` gets the new text after each change. `bun run e2e:editor` types an exercise into the editor in Chromium and checks the text, undo, clicking and the redraw time.

## License

The kit is licensed [GPL-2.0-only](LICENSE), because its chart modules `doc`, `lyrics`, `marks`, `scanned`, `score-chart` and `suggest` (`gigbag.js/charts/`) wrap chordsheetjs, which is GPL-2.0-only.

`gigbag.js/charts/` `follow`, and `marks` which imports it, also pull in diff-match-patch (Apache-2.0), which the Free Software Foundation holds incompatible with GPLv2. The player, click and render modules reach neither library. [ATTRIBUTIONS.md](ATTRIBUTIONS.md) lists every outside source.
