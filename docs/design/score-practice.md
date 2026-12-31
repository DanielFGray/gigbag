# Score practice

A student plays a passage of an alphaTab score to the click. The kit grades each written note for timing and pitch, and shows the result against the score. dfg.rocks is the first app to use it.

## The take

- The run is the selected bars, or else the whole score. It uses the track the player draws, at the trainer speed.
- The click follows the score: a list of click times built from the score's tempo map and per-bar meter. Compound meters (6/8, 9/8, 12/8) click dotted beats, as `clickOptionsOfTimeSignature` maps them. The count-in uses the first bar's meter.
- Accents mark the start of each bar and of each beat group (`beatGroups`). The groups are the score's beaming where it writes one; otherwise an odd meter of 5 beats or more is 2s ending in a 3 (7/8 is 2+2+3). 15/8 and 15/16 are odd meters: they click every written beat. Groups no longer than a click add no accents.
- `readTake` (charts/take, designed in [take-rhythm.md](take-rhythm.md)) writes a take in the same bars and groups: it takes each bar's meter (`barTimeSignature` reads one from a score), writes `\ts`, and ties a note rather than hide a group's start.
- The click engine's AudioContext is the one clock. The engine measures latency on it. alphaTab stays silent during a take.
- A take's audio stays in the browser until the player saves the take. A saved take keeps its audio (see Saved audio).
- The engine keeps the take's loudness envelope at 100 values a second on the click's clock from the first beat after the count-in, with the speaker-to-mic latency removed: one 6-bit dBFS level each 10 ms in a base64url string (6 KB a minute), which cannot be played back as audio. `Take.envelope` carries it; with a missed click, the browser's latency estimate is removed instead.
- The engine's `Captured` events carry the raw mic blocks, for the grader in the browser. The developer take recorder (`bun run record`) writes them out as WAV, lossless, to the developer's own computer, to build the real-take test set.

## Saved audio

A saved take keeps what the player sounded like: a teacher listens back, and a later grader can grade it again.

**The kit** encodes the captured blocks to mono Opus at about 32 kbit/s (about 0.25 MB a minute). The audio starts at the report's time zero, with the measured latency already taken out, so a note time in the report is a position in the audio. The mic hears the click, so the recording holds it too. The kit stores and uploads nothing.

`encodeOpus` (click/opus) takes a `RecordedTake` and gives one Ogg Opus file:

- Ogg, because it states the encoder's lead-in and the true length, so a decoder gives the take back to the sample. WebKit plays it from iOS 18.4.
- The browser encodes (WebCodecs `AudioEncoder`; the kit writes the Ogg pages itself). Safari has it from 26. A browser without it fails the call, and the app saves the report without audio.
- A take with no measured latency fails too: it has no report to line up with.
- Everything before time zero is cut: the count-in, and the start of a first note played early.
- A browser resamples a 44.1 kHz take to Opus's 48 kHz; Chromium's audio is then about 0.7 ms late.

The rest is the app's. These are dfg.rocks' rules.

**Upload.** Only _Save to practice log_ sends audio, after the report: a signed-in student, their own take, a library material. A take that is not saved, a signed-out reader's take and a `/click` take never leave the browser. A save whose audio upload fails keeps the report and offers to send the audio again while the page holds it.

**Storage.** The app's file storage (local disk or S3), one private object per take, named by the take's id. It is read through an API that checks the rule below, never through a public URL. It is left out of backups and object versioning, so a deleted recording is gone.

**Who plays it.** Whoever may read the take: the student, their family members, teachers and admins.

**Retention.** 30 days from the day the server stored the audio. After that nobody can play it in the app, and a daily sweep deletes it. The report, note times and envelope stay, so the take still draws.

**Pin.** A teacher or admin pins a take that can still be played, to keep its audio playable past 30 days. Any teacher or admin unpins it. Unpinning a take older than 30 days ends playback at once, and the page says so first. A pin does not stop the student or a guardian deleting the audio.

**Minors.** A guardian is a parent account in the student's family.

- A student whose family has a guardian counts as a minor until a guardian says the student is 18 or older.
- Any other student is asked once, before the first save with audio, whether they are 18 or older. The answer is their own word.
- A minor's audio is kept only after a guardian allows it, and used for training only after a guardian's second, separate yes. A minor with no guardian saves reports without audio.

**Training opt-in.** Off by default. An adult switches it on for themself; for a minor a guardian does. It covers takes saved while it is on: their audio and report may be used to tune, test and train the grader. That audio is kept until the opt-in is withdrawn, past the 30 days. The app still stops playing it at 30 days unless pinned. Withdrawing releases every take the opt-in covered, and opting in again does not take them back. Takes used for tuning outside the app are a mirror of what the app holds for training: each tuning run first brings it up to date, removing what was withdrawn or deleted. A model already trained is not retrained.

**Deletion.** The audio object lives while something holds it: the 30 days, a pin, or the training opt-in. When nothing does, the sweep deletes it. These delete it whatever holds it:

- the student or a guardian deletes the take's audio;
- a guardian withdraws the permission to keep a minor's audio (every take of that student, and their training opt-in);
- the take is deleted, including with its account or material.

**Consent record.** Each answer (18 or older, keep audio, train) is kept with who gave it, when, and the version of the wording shown. A change adds a row; the latest one counts.

## Timing

- **Written onsets** come from `scoreOnsets` (charts/score-onsets): alphaTab's MIDI reading in play order. Each onset's beats name the written sources of its emitted notes. A later trill or tremolo stroke through a tie or slide and a delayed strum string retain the originating beat. Simile bars name the copied beats. Rhythm positions and run membership follow the played bar even when a source beat is written in an earlier bar.
- **Legato** onsets may make no attack the detector hears: every note that starts there is a hammer-on or pull-off destination, a slide's destination, tapped or slurred. An unheard legato note is "not heard", never "missed". A slide in from nowhere is picked, so it is not legato.
- **Alignment** (`alignTake`, charts/score-align) pairs played notes with written onsets in order, like a diff. It takes the cheapest pairing, costed in ms: each onset left unplayed and each note left over has a fixed cost, and each pair costs the change in offset from the pair before it. A legato onset left unplayed costs nothing. The first pair's change is from 0, because the student starts on the click.
  - A change up to MERGE_SECONDS keeps pace and costs its size. A bigger one is a **slip** and costs a fixed amount more, so that one jump is cheaper than the same distance in steps.
  - However far it goes, a change costs no more than one missed onset and one extra note. So a skipped beat reads as missed notes plus a drift change, and a repeated bar as extra notes plus a drift change. With cost growing with distance, a repeated bar cost more than misreading the rest of the take.
  - Timing alone cannot place every slip. In a run of equal notes a skipped note reads as the last one missed. The note played after a skipped beat can fit the skipped onset on time or the next onset early, at equal cost, so either neighbour can read as missed. Two bars of like rhythm can be taken for each other. Pitch evidence is what settles those.
  - A note more than 15 s from where it was written is not paired. This bounds the time and memory a long take needs.
- Written onsets closer together than MERGE_SECONDS (a grace note, a flam) form one **group**, which the listener hears as one note. The note is timed from whichever onset of the group changes the offset least, so a rushing student's beat is not read as a late grace note. The group's gap runs to the next group.
- **Offset** is the played time minus the written time, on the click's clock, after latency.
- **Drift** is the student's own pulse against the click. It is a fit of straight-line segments, with a cost for each new segment, over the offsets of notes that start on a beat. Only on-beat notes count, so an offbeat or a 16th played wrong cannot move it. A segment's line is one that a single note cannot move, so one wrong note stays a placement error: flat at the median offset of two notes or more, or, for five notes or more, sloped by the median of the slopes between every two notes when that line is closer by summed absolute distance. The count is of notes, not of time, so a bar with a rest on a beat, a 3/4 bar or a bar of half notes can change the pulse on its own. Two neighbouring on-beat notes off by the same amount are therefore a change of pulse, not two mistakes. A change too small to pay for its segment stays in placement, or reads as a ramp over the notes around it: at the present segment cost, a step under about 36 ms between two three-beat bars, which leaves up to 14 ms in placement. A flat segment has no longest length; a sloped one spans at most 16 notes. A change starts where the on-beat notes change, so it does not leak across a bar line. If the alignment found a slip on an offbeat just before that, the change starts at the slip: the slip sets when the new pulse begins, never its value. A ramp is allowed, so a gradual speed-up reads as drift. (A running median was tried in the prototype: it took rushed offbeats for drift and spread a dragged bar into the next one.)
- **Placement** is offset minus drift. It is what each note is graded by. Drift is reported on its own, per bar ("your pulse dragged ~38 ms").
- **Tolerance:** one default curve gives the tight and ok windows from the gap to the next written note. It is stricter when there is time to be precise: ±8/±20 ms at gaps of 500 ms and over, widening to ±15/±38 ms at 75 ms. The kit takes a strictness factor; dfg.rocks uses the default for every student. The anchors are provisional until the real-take set tunes them.

## Rhythm figures

- Each written onset is labelled with where it falls in its beat, what the written score puts around it, and the shape of its figure (`rhythmLabels`, charts/score-rhythm). The labels read the written score only — each onset's played tick and bar offset, and each bar's time signature — so they are fixed per piece and can be computed once. The report groups onsets into figures by them and ranks the figures worst first.
- **Place in the beat** names the onset's offset inside its bar's beat unit, on a 12-step scale. A simple meter's beat (a quarter in 4/4) names its straight sixteenths (1 e & a) and its triplet divisions; a compound meter's beat is the dotted beat (`clickOptionsOfTimeSignature` maps the meter, the same beat the click counts) and holds only three eighths, so its second and third read as triplet positions and anything finer has no name. A pick-up bar is written short, so its onsets are shifted to where the full bar it stands for puts them, like the click counts them. A grace note is an ornament, not a beat position, and stays out of the gap chain. A before-beat grace attacks before its beat and reads "other tuplet"; an on-beat grace attacks on its beat and reads "on the beat", and the note it ornaments keeps its written position even though its played attack is squeezed late by the grace.
- **Context tags** read the immediately previous written beat of each voice that attacks at the onset: a rest, a beat of tied notes, or a note longer than the beat unit. A beat another voice only sounds through starts nothing, so it gives no tag. Later strokes use their slice's rhythm position and give no previous-beat context tag. An off-beat onset whose next beat position holds no attack of the run is syncopated; a beat beyond the last onset's bar is not "empty", because the labels see only the bars their onsets name. The run's first onset is the first note of the run.
- **Rhythm cell** compares the written gap before the onset with the gap after it, in ticks along the played path (the written distance through repeats). Equal gaps are even; an uneven ratio at a triplet position is triplet feel; otherwise the larger gap names long-short (a dotted figure's ratio) or short-long. Grace notes stay out of the gap chain, so a figure's neighbours measure past the ornament.
- The labels label the array they are given. Label a whole piece once and slice runs from that: the array's edges (the first note, missing neighbours, the end of the written span) are then the piece's edges, not a run's.

## Pitch

- A pitch is **tracked**, not checked. basic-pitch runs in a browser module worker (`charts/pitch-worker`, started by `transcribeTake` in `charts/take-pitch`) on the finished take, on TensorFlow's wasm backend only; the Vite plugin serves the worker and its model and wasm files under `/gigbag/pitch/`. It gives notes, chords and pitch contours, with the contour read in cents from basic-pitch's one-third-semitone grid (its constant one-bin offset removed against equal temperament).
- `gradePitch` (`charts/score-pitch`) gives each written onset: right or wrong pitch (for a chord, which of its notes sounded, which are missing and which were extra), whether a bend or slide reached its target (within 50 cents), vibrato width (peak-to-peak cents after a straight-line trend and attack/release frames are removed), and cents sharp or flat from the written or bend/slide target. The expected pitches filter out the false notes basic-pitch reports at overtones of a written pitch. Onsets that share a played note (a grace note and its beat) are heard together.
  - **Glides** are the written movements of a sounding note: bends, slides and slides in. The pitches between a glide's start and target are not wrong notes; a slide in from nowhere may start up to 5 semitones away, on its approach side only. The onset a sound starts from carries all of its glides, because a legato slide's destination and a tied note start no onset. A chain of slides must reach each target in order. Tuning uses the contour from the last landing, so a slide back cannot reuse its starting note. A glide whose destination is due past the run's end is not graded: the click stops before it is due, and a note of the run's last bar sounds only until the run ends. A jump or an alternate ending can sound the same written bar again inside the run, so the played pass decides, and the same slide can be graded on one pass and not on the next.
  - Each heard pitch belongs to one written pitch in the attack. A bend heard only at its target can stand in for the starting note unless another chord tone owns that pitch. In that case the bending string must reach the target on its own contour.
  - basic-pitch often reports a glide's arrival as a second note. It counts for the glide when it starts within the onset's written duration, even if the listener took it for an extra attack. A note at a later written attack goes to the glide only when that attack does not write its pitch, and either the note starts clearly before the attack or the glide is written to sound on past it.
  - A legato onset that was "not heard" is graded from the notes around where it was due on the student's own pulse. Its timing stays "not heard". With no note there it has no pitch grade, because silence does not show a wrong pitch. A missed onset has none either.
- The release covers guitar (single notes, chords, bends, slides, vibrato), piano and voice. Bass is a best effort. Drum tracks are graded for timing only.
- Pitch evidence is an extra match cost in the alignment (`charts/score-align`, `pitchMatcher`): `attachPitches` ties transcribed notes to played note times, `alignTake` takes them as `PlayedNote`, and a pair whose heard pitch disagrees with its written pitch costs extra. If only possible overtones remain, the written notes count as missing. An attack without any transcription adds no pitch cost.
- **Live:** a small instant tracker (YIN-style, single notes) draws a pitch trace while the student plays, and powers the tuner. It is feedback only: the grade always comes from basic-pitch. It answers at most 65 ms after a string starts. It runs only while a part shows its readings (up to 100 a second); they stay out of the take, and only the newest 30 seconds are kept, so a long session costs no more than a short one.

## Report

The kit returns plain, JSON-serializable data with a version number, and stores nothing; the app saves it, with the audio beside it (see Saved audio). It covers the whole piece, each bar (with drift) and each rhythm figure (ranked worst first). It names the run it was played over (track, bars, speed) and lists, for each written onset of that run, the note played for it, its drift, placement and grade. It includes every played note's time and the take's loudness envelope (about 100 values a second), so a saved take can be drawn again. It carries each onset's pitch grade when the app passes in `gradePitch`'s results. A report from before pitch existed reads "timing only".

Figures rank worst first by the fraction of their played and missed onsets that fall in the ok band, then the fraction that fall in the tight band. A missed onset counts as in neither band, since skipping a written note is worse than playing it late; a legato onset that was not heard is not evidence either way, since it may have sounded without an attack, so a figure with no played and no missed onset ranks after every figure with timing evidence. A figure must occur at least twice to be listed: one chance occurrence is not a figure to work on. An extra note counts in the bar of the nearest written onset, since it has no written bar of its own. The bar counts of the result views go by the same rule (in a repeat, that onset's pass), and the lane draws an extra played outside its bar at the bar's edge.

## Display

- A summary line and "Work on" chips. A chip loops its bar in the player.
- A switch between three views. The viewer's last choice is remembered.
  - **Onset lanes**, one per bar: written notes hollow, played notes filled and joined to them, leaning left when early and right when late, with the ms printed. ✕ marks a missed note, + an extra note, and a dashed line the student's pulse.
  - **Ideal against actual**: mirrored loudness envelopes for each bar.
  - **Zoomed bar**: one bar large, in both views.
- No result relies on colour alone. On the score, colour is a secondary cue, and a missed note gets an X head.
- Open: how a wrong pitch shows. It will be decided by prototyping with real recordings.

The kit draws this in two parts. `ScorePractice` runs the take and grades it; `TakeResult` draws any report, a saved one included, and reads nothing but the report and the score. No view aligns a take again.

On the score, each played note takes the colour of its grade and a missed note gets an X head. A tab staff has no note heads, so a missed note also gets a ✕ above its beat. A legato note that was not heard gets no mark. The marks stay until the next take starts. A key under the view switch names the shapes.

A take ends by itself once the mic has passed the run's last bar. Stop before that grades nothing. A take whose count-in latency could not be measured (headphones) is not graded, and says to use speakers. A take whose pitch cannot be read is graded on timing alone, and says so.

## Sources

- The prototype is on dfg.rocks branch `prototype/score-take` (`app/routes/prototype.score-take.tsx`).
- The real-take test set is recordings by the user, made with `bun run record`, each with a written verdict. It tunes the tolerance anchors, the alignment costs, the drift segment cost and the pitch thresholds.
