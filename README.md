# gigbag.js

Browser music tools shared by dfg.codes, dfg.rocks and setlist.

| Import                                 | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gigbag.js`                            | alphaTab asset URLs and settings helpers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `gigbag.js/vite`                       | the Vite plugin that serves alphaTab's fonts, sound font and script                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `gigbag.js/react`                      | `StaticScoreFrame`: shows the static score until the player has drawn, and always in print                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `gigbag.js/player/*`                   | the score player: the `useScorePlayer` hook (load, play, seek, speed trainer, tracks and mixer, selecting bars) and its controls                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `gigbag.js/render`, `gigbag.js/static` | a score as static SVG, on the server or in the browser, with its HTML and print CSS                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `gigbag.js/png`                        | that static score as a PNG, on a server, for link previews and thumbnails                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `gigbag.js/exercises`                  | drum exercises: a stroke (sticking letter or named limb or kit piece, accent, grace, diddle) on a subdivision fills each bar of a meter; transforms rotate, invert, displace accents and map limbs to kit voices; `toAlphaTex` writes the score alphaTab reads ([design](docs/design/exercises.md))                                                                                                                                                                                                                                                                                                                                                                                       |
| `gigbag.js/charts/*`                   | chord charts: ChordPro documents, transposition, voicings, numerals, phrases, recorded takes (`take`: rhythm; `onset-pitches`: each note's pitches; `take-tab`: the take as tab, on strings and frets chosen by `fingering`), a score's notes in time (`score-onsets`), a take aligned with them (`score-align`: each note's offset, drift and placement), and that take's report (`score-report`: whole piece, bars, rhythm figures, note times and loudness envelope as plain JSON), and take pitch: basic-pitch in a browser worker (`take-pitch`), each onset's pitch grade (`score-pitch`), and chord-chart practice: which of a chart's chords sounded, and when (`chord-practice`) |
| `gigbag.js/click/*`                    | a click track that listens on the mic and scores how far each note lands from the beat: the `useClickTrack` hook, its controls (`controls`) and readouts (`readouts`); `recording` keeps a take's audio, `opus` encodes it as an app saves it (Ogg Opus from the report's time zero; needs WebCodecs, so Safari 26 or later) and `take-upload` sends it to a server and reads it there; a take also keeps its mic loudness at 100 values a second (`envelope`)                                                                                                                                                                                                                            |
| `gigbag.js/editor/*`                   | the notation editor's engine: `editor` (one score and its branching undo history), `commands` (notes, techniques, rests, beat length, bars), `change` (what a command is), `settle` and `hit` (what a point of the drawn score means) (docs/design/score-editor.md); note entry on tab and drum staves (`entry-session`); a touch and mouse editor for a score (`NotationEditor` in `notation-editor`, with `score-io` to open and save files); and a tab editor worked from the keyboard (`TabEditor` in `tab-editor`, `tab-keys`)                                                                                                                                                       |

Score practice (a take graded against a score for timing and pitch) is designed in [docs/design/score-practice.md](docs/design/score-practice.md).

## Install

Apps install the kit as a git dependency on a tag (`"gigbag.js": "git+…#vX.Y.Z"`), so container builds see it like any other package. For local work across both repos, `bun link gigbag.js` (without `--save`) in the app replaces the installed copy with a symlink until the next install.

`alphaTabAssetUrls()` and `StaticScoreFrame` follow the app's Vite `base`: a path such as `/app/`, or a relative one such as `./`.

alphaTab comes from the kit's fork of CoderLine/alphaTab: apps point their `@coderline/alphatab` dependency at a fork release tarball (`https://github.com/DanielFGray/alphaTab/releases/download/v<version>-dfg.<n>/coderline-alphatab-<version>-dfg.<n>.tgz`), which carries the kit's customizations in its own build. `gigbag.js/charts/score-chart` needs `1.9.0-dfg.11` or later: an older release does not say which repeat pass a bar is on, so stacked verses would all read as the first. The score onset reader needs 1.9.0-dfg.12 or later for MIDI note source attribution.

`gigbag.js/click/engine` loads its audio worklet from `/gigbag/capture-worklet.js` under the app's Vite `base`, a file the `gigbag.js/vite` plugin serves in development and emits in a build. A page that sets a Content-Security-Policy needs nothing beyond `script-src 'self'`: a worklet falls under `script-src`, not `worker-src`, and a same-origin file is covered by `'self'`.

## PNG previews

A browser loads no web fonts for an SVG shown through `<img>`, so link previews and thumbnails need a PNG. `renderScorePng` (`gigbag.js/png`) draws one with [resvg](https://github.com/thx/resvg-js), on a server only:

```ts
const score = yield * renderScoreSvg(source, { width: 800 })
const png =
  yield *
  renderScorePng(score, {
    fontDirectory: path.join(alphaTabDistDir(root), "font"), // alphaTabDistDir from gigbag.js/vite
    textFonts: ["/fonts/LiberationSans-Regular.ttf", "/fonts/LiberationSans-Bold.ttf"],
    width: 1200,
  })
```

`textFonts` are the only fonts for titles, fret numbers and other words: no system fonts are read, so a container needs no font setup and every machine draws the same picture. They must be TrueType or OpenType files (`.ttf`, `.otf`, `.ttc`): resvg skips a web font (`.woff`, `.woff2`) or any other file without an error, and the PNG has no words or fret numbers. The score asks for Arial and Georgia; a family the files lack is drawn in the first file. To keep serif titles beside sans numbers, give files for both and name their families in `settings.display.resources` when rendering the SVG.

## Score player

`useScorePlayer` returns `state` without the playback position, and the position apart from it as `position`. alphaTab reports the position about every 10 ms while a score plays, so read it only in the component that shows it: pass `position` to `SeekBar`, or call `usePositionMs(position)` (`gigbag.js/player/position`). The component that calls the hook then renders only when the rest of the state changes. `bun run e2e:player` checks this in Chromium with real playback.

`useClickTrack` returns the live pitch apart from the take in the same way, as `pitch`: pass it to `Tuner` (`gigbag.js/click/tuner`) and `PitchTrace` (`gigbag.js/click/pitch-trace`), which draws it against written notes such as `scoreOnsets`.

A finished take's pitch is graded by basic-pitch in a browser worker: `transcribeTake` (`gigbag.js/charts/take-pitch`) reads a `RecordedTake` and returns its notes on the take's click clock after latency; `gradePitch` (`gigbag.js/charts/score-pitch`) grades each aligned onset for pitch, chord notes, bend/slide target, vibrato and cents, dropping overtone false notes. `alignTake` takes a played note with the pitches heard at it (`attachPitches` builds them) and adds a pitch mismatch cost. The Vite plugin bundles the worker and serves its model and wasm files under `/gigbag/pitch/`, all below the app's Vite `base`; a page's Content-Security-Policy must allow WebAssembly (`'wasm-unsafe-eval'` in `script-src`) for the model to run.

Without a score to grade against, `readTake` (`gigbag.js/charts/take`) reads the rhythm of a take and `onsetPitches` (`gigbag.js/charts/onset-pitches`) reads each of its notes as a single note, a two-note shape or a chord. `takeTab` (`gigbag.js/charts/take-tab`) writes both as tab, with ties, rests, a string and fret for each pitch and a name above each chord. `nameChord` (`gigbag.js/charts/chord-name`) names a chord, and `takeTex` (`charts/take`) writes such names above a slash staff ([take rhythm and pitches](docs/design/take-rhythm.md)).

Chord-chart practice ([design](docs/design/chord-practice.md)) reads the same transcription against a lyrics chart. `chordPractice(renderLyrics(source, key), beatsPerBar)` gives the chord changes; `followChords` finds them at the player's own pace in the notes of `transcribeAudio`, and `timeChords`, for a chart whose chords are all in bars, times them against a click in the notes of `transcribeTake`. `chartClick` reads the chart's tempo and meter.

A mouse selects by dragging. On a touch screen a drag scrolls the page, so pass `selectByTap: true`: tapping a bar selects it, and tapping another extends the selection to it.

## Tab editor

`TabEditor` (`gigbag.js/editor/tab-editor`) edits one guitar track of an alphaTex score. Digits write frets on the cursor's string (two quick digits make 10 to 30), the arrows move between beats and strings, `+` and `-` change the note value, and letters add techniques; the editor's Keys list holds the rest. A click on the tab puts the cursor on that beat and string. Moving past a bar's last beat adds a rest of the same length, and past a full last bar starts a new bar. A bar whose beats do not add up is marked and kept.

The editor reads `tex` into alphaTab's score model and changes it with the engine's commands, so undo and redo are the engine's ([score editor](docs/design/score-editor.md)). `onChange` gets the score as alphaTex after each change, written by alphaTab's exporter, so other tracks and anything else alphaTab reads are kept; the first change rewrites the text in the exporter's layout. `canEditAsTab` (`gigbag.js/editor/entry-session`) says whether a text can be edited this way. `bun run e2e:editor` types an exercise into the editor in Chromium and checks the text, the drawing, undo, clicking and the redraw time.

## Notation editor

`NotationEditor` (`gigbag.js/editor/notation-editor`) edits one tab or drum track of an alphaTab score, by touch or mouse. Tap a slot, then write with the pad: frets or drum pieces, rests, a new beat, note values, dots, triplets, ties, ghost notes, accents and dynamics. The pad floats by the note (under its bar where there is no room beside it) or docks under the score; its dock button switches. Drag a placed note to another beat or string; a drum hit moves between beats only. The toolbar adds, deletes, copies and pastes bars, and undoes. Several notes on one beat make a chord.

Only the first voice of a bar is edited. A note in a second voice is drawn, but the cursor does not find it: a drum hit there (many Guitar Pro drum parts keep the feet in a second voice) reads as not hit, and its piece writes another in the first voice.

```tsx
const { score, format } = openScore(file.name, new Uint8Array(await file.arrayBuffer()))
<NotationEditor score={score} track={0} onEdit={({ placement }) => count(placement)} />
const saved = saveScore(score, format, file.name)
```

The editor changes `score` in place. `openScore` and `saveScore` (`gigbag.js/editor/score-io`) keep alphaTex as alphaTex and write any other file alphaTab reads as Guitar Pro 7. `onEdit` says where the pad was at each change, for an app that wants to count it; the kit sends nothing anywhere. The app styles the parts (`data-part`); the pad and overlays set only the layout they need.

### Reviewing a take

Given `takes`, the editor selects bars (`Start bar`, `End bar`, `Clear bars`), records them (`clickTrack` and `TakeRecorder`), and shows the recorded take of a part with strings for review: the draft of its bars as tab beside a player for its audio, the playing note highlighted and unsure beats flagged. The player moves the take by a 16th, reads a beat on another grid, renames a chord or fixes a shape, and accepts it bar by bar; Undo takes an accepted bar back.

```tsx
<NotationEditor score={score} track={0} takes={{ storeKey: scoreId }} />
```

An app that records outside the editor can still pass `recorded` and `onRecordAgain`. The editor keeps the take and its audio in this browser (IndexedDB) under `storeKey` until it is deleted or replaced, and sends neither anywhere. The pitches are read in the pitch worker, which `alphaTabAssets()` serves.

`bun run playground` serves a page that opens a file, edits it, records selected bars and saves it, at http://localhost:4392; `bun run playground --tailnet` also serves it over HTTPS to the tailnet, for a phone. `bun run e2e:playground` edits it in Chromium with real touches, and selects, records and reviews a take through a fake mic.

## Score practice

`ScorePractice` (`gigbag.js/player/score-practice`) goes under a score player. Listen counts in and clicks the selected bars (else the drawn `bars`, else the whole score) at the score's meter and tempo, hears the player, and shows the graded take; its design is [docs/design/score-practice.md](docs/design/score-practice.md). The app parses the score itself and hands the same object to both:

```tsx
const player = useScorePlayer({ source: { score }, bars })
return (
  <>
    <div ref={player.host} />
    <ScorePractice score={score} player={player} bars={bars} onTake={save} />
  </>
)
```

The app needs the `alphaTabAssets()` Vite plugin, which serves the capture worklet and the pitch worker. `TakeResult` (`gigbag.js/player/take-result`) draws a saved report. Both are unstyled: `parts` puts the app's classes on their elements. `bun run e2e:practice` checks a take in Chromium through a fake mic.

## Recording takes

`bun run record` serves a page for recording the real-take test set ([score practice](docs/design/score-practice.md)): choose a score, select bars, record, and the audio (WAV), its details (JSON) and a copy of the score are written to `~/music/gigbag-takes` (or `GIGBAG_TAKES`). Open it at http://localhost:4391. `bun run record --help` lists its flags.

The page lists the kit's own test exercises (`test/fixtures/soundfont/*.atex` and `test/fixtures/pitch/*.atex`) first, as buttons to tap. `bun run record --scores <dir>` adds another folder of scores to that list (for example a Guitar Pro library; subfolders are read too), and the flag can be repeated. A file picker below the list still chooses a score from the device itself.

To record on a phone, both the phone and the computer must be on the same [tailnet](https://tailscale.com/kb/1136/tailnet):

1. On the computer, run `bun run record --tailnet` (add `--scores <dir>` to offer a folder of scores). It prints an `https://` address: browsers open the mic only over HTTPS.
2. Open that address on the phone and allow the microphone.
3. Tap a score in the list (or choose a file from the phone), tap the first bar and then the last, and press Record. Play through the phone's speaker, not headphones: the latency is measured from the count-in clicks the mic hears. Keep the screen on until you press Stop.
4. Write the verdict, then press "Stop and save". The status says whether the take reached the computer; if not, press "Upload again" or download the two files.

Stop the recorder with Ctrl-C, which also takes the address down. `bun run e2e:record` tests the page at phone width with touch and a fake mic, including choosing a listed score.

## License

The kit is licensed [GPL-2.0-only](LICENSE), because its chart modules `doc`, `lyrics`, `marks`, `scanned`, `score-chart` and `suggest` (`gigbag.js/charts/`) wrap chordsheetjs, which is GPL-2.0-only.

`gigbag.js/charts/` `follow`, and `marks` which imports it, also pull in diff-match-patch (Apache-2.0), which the Free Software Foundation holds incompatible with GPLv2. The player, click and render modules reach neither library. [ATTRIBUTIONS.md](ATTRIBUTIONS.md) lists every outside source.
