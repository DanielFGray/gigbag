# Score practice

A student plays a passage of an alphaTab score to the click. The kit grades each written note for timing and pitch, and shows the result against the score. dfg.rocks is the first app to use it.

## The take

- The run is the selected bars, or else the whole score. It uses the track the player draws, at the trainer speed.
- The click follows the score: a list of click times built from the score's tempo map and per-bar meter. Compound meters (6/8, 9/8, 12/8) click dotted beats, as `clickOptionsOfTimeSignature` maps them. The count-in uses the first bar's meter.
- Accents mark the start of each bar and of each beat group (`beatGroups`). The groups are the score's beaming where it writes one; otherwise an odd meter of 5 beats or more is 2s ending in a 3 (7/8 is 2+2+3). 15/8 and 15/16 are odd meters: they click every written beat. Groups no longer than a click add no accents.
- `readTake` (charts/take) writes a take in the same bars and groups: it takes each bar's meter (`barTimeSignature` reads one from a score), writes `\ts`, and ties a note rather than hide a group's start.
- The click engine's AudioContext is the one clock. The engine measures latency on it. alphaTab stays silent during a take.
- Audio never leaves the browser and is never saved. The engine keeps the take's loudness envelope at 100 values a second on the click's clock from the first beat after the count-in, with the speaker-to-mic latency removed: one 6-bit dBFS level each 10 ms in a base64url string (6 KB a minute), which cannot be played back as audio. `Take.envelope` carries it; with a missed click, the browser's latency estimate is removed instead.
- The engine's `Captured` events carry the raw mic blocks, for the grader in the browser. Only the developer take recorder (`bun run record`) writes them to a file, on the developer's own machine, to build the real-take test set. An app saves the report and the envelope, never the blocks.

## Timing

- **Written onsets** come from `scoreOnsets` (charts/score-onsets): alphaTab's MIDI reading in play order.
- **Alignment** pairs played notes with written onsets in order, like a diff. A slip of any size is drift, so a skipped beat reads as missed notes plus a drift change, and a repeated bar reads as extra notes plus a drift change. Written onsets closer together than MERGE_SECONDS (a grace note, a flam) form one group.
- **Offset** is the played time minus the written time, on the click's clock, after latency.
- **Drift** is the student's own pulse against the click. It is a fit of straight-line segments, with a cost for each new segment, over the offsets of notes that start on a beat. Only on-beat notes count, so an offbeat or a 16th played wrong cannot move it. A change starts where the on-beat notes change, so it does not leak across a bar line. A ramp is allowed, so a gradual speed-up reads as drift. (A running median was tried in the prototype: it took rushed offbeats for drift and spread a dragged bar into the next one.)
- **Placement** is offset minus drift. It is what each note is graded by. Drift is reported on its own, per bar ("your pulse dragged ~38 ms").
- **Tolerance:** one default curve gives the tight and ok windows from the gap to the next written note. It is stricter when there is time to be precise: ±8/±20 ms at gaps of 500 ms and over, widening to ±15/±38 ms at 75 ms. The kit takes a strictness factor; dfg.rocks uses the default for every student. The anchors are provisional until the real-take set tunes them.

## Pitch

- A pitch is **tracked**, not checked. basic-pitch runs in a worker on the finished take, and gives notes, chords and pitch contours. Each written onset gets: right or wrong pitch (for a chord, which of its notes sounded), whether a bend or slide reached its target, vibrato width, and cents sharp or flat. The expected pitches filter out basic-pitch's overtone false notes (+12, +19, +24, +28 semitones).
- The release covers guitar (single notes, chords, bends, slides, vibrato), piano and voice. Bass is a best effort. Drum tracks are graded for timing only.
- Pitch evidence is an extra match cost in the alignment, which helps in repetitive passages.
- **Live:** a small instant tracker (YIN-style, single notes) draws a pitch trace while the student plays, and powers the tuner. It is feedback only: the grade always comes from basic-pitch.

## Report

The kit returns plain, JSON-serializable data with a version number, and stores nothing; the app saves it. It covers the whole piece, each bar (with drift) and each rhythm figure (ranked worst first). It includes every played note's time and the envelope, so a saved take can be drawn again. A report from before pitch existed reads "timing only".

## Display

- A summary line and "Work on" chips. A chip loops its bar in the player.
- A switch between three views. The viewer's last choice is remembered.
  - **Onset lanes**, one per bar: written notes hollow, played notes filled and joined to them, leaning left when early and right when late, with the ms printed. ✕ marks a missed note, + an extra note, and a dashed line the student's pulse.
  - **Ideal against actual**: mirrored loudness envelopes for each bar.
  - **Zoomed bar**: one bar large, in both views.
- No result relies on colour alone. On the score, colour is a secondary cue, and a missed note gets an X head.
- Open: how a wrong pitch shows. It will be decided by prototyping with real recordings.

## Sources

- The prototype is on dfg.rocks branch `prototype/score-take` (`app/routes/prototype.score-take.tsx`).
- The real-take test set is recordings by the user, made with `bun run record`, each with a written verdict. It tunes the tolerance anchors, the drift segment cost and the pitch thresholds.
