# How other tools show timing against the written notes

Prior art for gigbag's timing view: what a player sees after a take, drawn from the report and the score. Sources read in December 2026.

## The short version

- Practice apps give each note a class (early, late, missed, on time) and show it in colour. Melodics is the only one we found that offers the whole set without colour: icons during play, and the words "Early" and "Late" with counts afterwards. Rocksmith+ writes the word "Late" by the note.
- Tools that show how far off a note was use position on a time axis, or shades of colour. Position is the one that works without colour. The clearest version is a tick per note over a shaded zone that means "good enough".
- No product we read shows the player's own drift apart from the placement of each note. gigbag's report already separates them, so no source shows how to draw it.
- A controlled study of live visual feedback found no gain in timing accuracy, and the abstract of a second says the same for timing patterns. A third, on one ornament, did find an effect. This leans towards showing timing after the take, as gigbag does.
- The next step is the same almost everywhere: loop the passage, slow it down, speed it up again.
- At a phone width, an offset drawn on the bar's own time scale is too small to see. A 20 ms offset is about 3.6 px in a bar at 120 bpm. A view needs its own millisecond scale, or a mark whose shape carries the direction.

The five candidate directions are at the end.

## How to read this

Terms, as gigbag's [design doc](../design/score-practice.md) defines them:

- Offset: when a note was played minus when it was written. Negative is early.
- Drift: the player's own pulse against the click, which moves slowly over the take.
- Placement: offset minus drift. This is what gigbag grades.
- Rhythm figure: a short written pattern, such as an offbeat eighth, that occurs more than once.

Every claim about a product or paper links to the page that states it, and text in quotation marks is copied from that page. Three kinds of statement are not from a source, and are labelled:

- "Seen in" means we read it off a picture the vendor published, not off text.
- "Our reading" is a conclusion we drew.
- "Not documented" means we looked at the vendor's pages listed here and found nothing. The product may still do it. We did not run the apps.

## Comparison

| Source                       | Timing detail shown                           | On the notation or beside it                | Early and late without colour                   |
| ---------------------------- | --------------------------------------------- | ------------------------------------------- | ----------------------------------------------- |
| Yousician                    | Not documented; it records an offset per note | On the scrolling notes                      | Not documented                                  |
| Rocksmith+                   | A "Late" label per note                       | On the note highway                         | The word "Late"                                 |
| Melodics                     | Class per note, then counts per class         | On a piano-roll grid, then a results screen | Icons in a setting; words on the results screen |
| Simply Piano                 | None documented, only right or wrong notes    | On the notation                             | Does not apply                                  |
| Drumeo (Musora)              | None documented                               | Does not apply                              | Does not apply                                  |
| Soundslice                   | Where written notes fall in a recording       | Waveform with small notes beneath           | Position                                        |
| Songsterr                    | None documented                               | Does not apply                              | Does not apply                                  |
| Guitar Pro 8                 | Tempo between sync points                     | Waveform with a bar grid                    | Position, and tempo in figures                  |
| Ableton Live, Cubase, REAPER | Position of each note or hit against the grid | Chart                                       | Position                                        |
| Logic Pro                    | Position, and how far audio was stretched     | Chart                                       | Position; the stretch shading is colour only    |
| Tick rows (Heyen et al.)     | Offset per note, per repetition               | Chart                                       | Position against a shaded zone                  |
| Beat circle (Benadon)        | Place in the beat and gap to the next onset   | Chart                                       | Angle                                           |
| Tempo graphs (Sapp)          | Tempo per beat                                | Chart                                       | Does not apply; it shows tempo                  |
| Performance Worm             | Smoothed tempo and loudness                   | Chart                                       | Does not apply; it shows tempo                  |

## Practice and rhythm apps

### Yousician

- Shows: Yousician's public dataset has a `data.timing_offset` for each note, the "Time between played and notated onset", in hundredths of a second, and says a correct note is "highlighted green" ([open data](https://yousician.com/open-data)). So the offset is measured. No official page we found says how the app shows early or late to the player.
- Where: on the notes. Piano has four notations: "enhanced, falling notes, colored, and sheet" ([notation options](https://support.yousician.com/hc/en-us/articles/208678605-Notation-options-in-piano)).
- Without colour: not documented. The same page spends colour on fingers, from a green thumb to a red little finger. Our reading: colour that already means "finger" cannot also mean "late".
- Phone: seen in the [App Store pictures](https://apps.apple.com/us/app/yousician-learn-guitar-more/id959883039), the guitar view is a phone held sideways, with notes scrolling along string lines.
- Next: "Wait To Play" pauses the song until the right note is played, and a tempo slider, an automatic tempo and a one-bar lead-in for loops sit beside it ([practice modes](https://support.yousician.com/hc/en-us/articles/201558362-Practice-and-Play-modes-in-guitar)). For hard parts the advice is "Move the sliders to loop difficult sections" ([how to practise](https://support.yousician.com/hc/en-us/articles/206912609-The-best-way-to-practice-guitar)).

### Rocksmith+

- Shows: a word on the note highway (the "noteway"). The release notes list a fault in "The "Late" indicator for playing a note too late" ([Fall 3 2023](https://www.ubisoft.com/en-us/game/rocksmith/plus/news-updates/7aZvpnGwD8VUEy6lNz6o8U/fall-3-2023-release-notes)), still open in [February 2024](https://www.ubisoft.com/en-gb/game/rocksmith/plus/news-updates/5Gml65icbRgsPDs0vD7Vf9/february-2024-patch-notes-new-music-and-updates). We found no page that mentions a matching word for early notes, an amount in milliseconds, or a timing summary.
- Where: on the scrolling notes.
- Without colour: the indicator is a word, so it does not need colour.
- Phone: not verified. We found no phone layout to cite.
- Next: Riff Repeater "allows players to select a passage of music to practice, providing options for looping, changing speed or difficulty" ([phrases tutorial](https://www.ubisoft.com/en-gb/game/rocksmith/plus/rocksmith-workshop/tutorials/phrases-sections-and-tones)). Song speed is a slider in the same tab ([song speed](https://www.ubisoft.com/en-gb/help/rocksmith-plus/gameplay/article/changing-the-song-speed-in-rocksmith/000097810)).

### Melodics

- Shows: a class per note during play. "Green means on time, orange - you're a little early, purple - you're a bit late." ([lessons page](https://melodics.com/lessons)). Seen in the [results screen picture](https://melodics.com/img/content/v2screens/keys-post-49.png): one row each for Perfect, Early, Late, Misplayed and Streak, with a count and a bar, beside a line chart of recent scores.
- Where: on a piano-roll grid during play ([picture](https://melodics.com/img/content/v2screens/keys-play-49.png)), then on the results screen. It does not use staff notation in either picture.
- Without colour: High contrast mode "Shows all notes in white with icons, instead of colors for early (orange), late (purple), missed (red), and perfect (green)." ([app settings](https://support.melodics.com/en/articles/6777096-melodics-app-settings)). The page does not describe the icons. The results screen names each class in words.
- Phone: Melodics has a drum app that is "Only for iPhone" ([App Store](https://apps.apple.com/us/app/melodics-drum-lessons-app/id6504540940)). Seen in its pictures: the play grid, the Early and Late counts and the score history are all drawn on a phone held sideways, while the lesson menu is upright.
- Next: practice mode, "to loop a section and slow it down", with Auto BPM to speed up again and Wait Mode to pause for the right note ([getting started](https://support.melodics.com/en/articles/6777061-get-started-with-melodics)). Seen in the results picture: Listen back, Try again and Practice are the first three buttons.

Its article on drum timing splits the skill as gigbag does. "Tempo stability" is one part, and "Placement" is another: "where your notes sit relative to the pulse" ([how to improve timing](https://melodics.com/blog/how-to-improve-timing-on-drums)). We found no screen that shows the two apart.

### Simply Piano

- Shows: whether the pitch is right. Blue is a correct note, yellow is correct after a hint, and red "(in moving stages only)" is a wrong note ([the basics](https://piano-help.hellosimply.com/en/articles/7943490-learning-with-simply-piano-the-basics)). That page describes no early, late or timing feedback.
- Where: seen in the [App Store pictures](https://apps.apple.com/us/app/simply-piano-learn-piano-fast/id1019442026), on the staff at a moving cursor.
- Without colour: does not apply to timing.
- Phone: seen in the same pictures, a phone held sideways with a few bars of two staves.
- Next: the app "guides you to the correct notes by color-coding them and showing a visual keyboard" (the basics, as above).

### Drumeo (Musora)

- Shows: no timing feedback is documented on the [App Store page](https://apps.apple.com/us/app/musora-the-music-lessons-app/id1460388277). It is a lesson and play-along app.
- Where, and without colour: does not apply.
- Phone: not checked beyond the listing.
- Next: "Loop sections to focus on the parts that need the most work" and "Adjust tempo to slow songs down or push your limits" (same page).

## Notation tools

### Soundslice

- Shows: how a recording lines up with the score. It does not grade a player. A syncpoint ties a moment in the recording to a bar: "each syncpoint corresponds to a bar's downbeat in your notation" ([adding syncpoints](https://www.soundslice.com/help/en/creating/syncing/171/adding-syncpoints/)).
- Where: beside the score, in an editor. "you'll see small music notes below the waveform. We call these guide notes" ([guide notes](https://www.soundslice.com/help/en/creating/syncing/27/guide-notes/)). The notes come from the score, and can be dragged to match the sound.
- Without colour: position. Our reading: a guide note that does not sit under its attack in the waveform is early or late by the gap you see.
- Phone: "you can pinch-zoom using two fingers directly on the waveform" on a touch device ([navigating](https://www.soundslice.com/help/en/creating/syncing/170/navigating/)). We found no picture of the editor on a phone.
- Next: correct the alignment, not the playing.

### Songsterr

- Shows: no timing feedback is documented on its [help](https://www.songsterr.com/help), [Plus](https://www.songsterr.com/plus) or [App Store](https://apps.apple.com/us/app/songsterr-tabs-chords/id399211291) pages.
- Where, and without colour: does not apply.
- Phone: seen in the App Store pictures, the tab player is a phone held sideways showing one row of tab, with controls laid over it.
- Next: "Adjust playback speed without changing pitch." and "Allows you to playback the selected measures over and over again." (Plus page).

### Guitar Pro 8

- Shows: the tempo of a recording against the score. "A grid overlays the waveform, reflecting your score's bar structure.", and sync points can be dragged, which changes the tempo shown ([audio track](https://www.guitar-pro.com/docs/gp8/audio/backing-track)). It does not grade a player.
- Where: beside the score. Seen in the picture on that page: a triangle and a bpm figure at each sync point, above the waveform, with dashed lines for the beats.
- Without colour: position for each beat, and a printed number for the tempo.
- Phone: not verified. The [mobile app](https://apps.apple.com/us/app/guitar-pro/id400666114) is a separate product, and we did not find the audio track in its listing.
- Next: "The Progressive Speed option increases the score's playback speed with each repetition." ([speed](https://www.guitar-pro.com/docs/gp8/audio/playback/speed)).

## DAW timing views

A DAW is a program for recording and editing music. All four put notes or audio against a grid, beside any notation, and read early as left of a line and late as right of it. Their next step is to correct the recording instead of playing it again. None of the pages below describes a phone layout, so the phone question stays open for all of them.

### Ableton Live 12

- Shows: each MIDI note as a block over a time ruler. When a note is moved it can also "snap to an offset, which is based on the original placement of the note relative to the grid", which keeps "a groove or loose playing style" ([editing MIDI](https://www.ableton.com/en/live-manual/12/editing-midi/)).
- Timing as a pattern: "The timing and volume information from any audio or MIDI clip can be extracted to create a new groove." ([grooves](https://www.ableton.com/en/manual/using-grooves/)). Our reading: a player's habit can be treated as one repeating shape, not only as separate errors.
- Next: quantize (move notes to the grid), in full or "only by a percentage of the set quantization value" (editing MIDI, as above).

### Logic Pro

- Shows: detected attacks marked on the waveform. "any detected transients are marked in the audio regions", and flex markers stretch the sound between them ([Flex Time overview](https://support.apple.com/guide/logicpro/flex-time-and-pitch-overview-lgcp15968647/mac)).
- Without colour: attack positions read by place. The amount of stretch does not. In the Logic 9 manual, "Time compression is shown in increasing shades of green" and "Time expansion is shown in increasing shades of orange" ([Logic 9, Flex Time](https://help.apple.com/logicpro/mac/9.1.6/en/logicpro/usermanual/chapter_16_section_5.html)). We did not find the colours stated in the current guide.
- Next: move a marker, or quantize the track.

### Cubase Pro 15

- Shows: the grid, and how far from it still counts. Two settings draw a zone around each grid line ([Quantize Panel](https://www.steinberg.help/r/cubase-pro/15.0/en/cubase_nuendo/topics/quantizing_midi_audio/quantizing_quantize_panel_c.html), musical grid options):
  - Safe Range "Creates a safe zone before and after the quantize positions." and "events within this zone are not quantized. As a result, slight variations are kept."
  - Catch Range is the reverse: "quantizing only affects audio or MIDI within the set distance from the grid lines. This is reflected in the grid display."
- Our reading: Safe Range is the same idea as gigbag's tight window. Inside it, a difference is style and not an error.
- Next: apply quantize, or have a playback loop running while changing the settings.

### REAPER

- Shows: audio items and MIDI notes against the project grid. Stretch markers "can be used to speed up or slow down part of an audio item" ([user guide 6.81](https://dlx.reaper.fm/userguide/ReaperUserGuide681c.pdf), section 10.7).
- Next: quantize, which "moves each note to the closest point on the timing grid" (section 13.23).

## Published work

### Tick rows with a tolerance zone

Heyen and others, "Make the Unhearable Visible" ([arXiv 2601.16708](https://arxiv.org/pdf/2601.16708), section IV-B, figures 4 to 7).

- Shows: one row for each repetition of a pattern, with the same beats lined up vertically and one tick per note onset. They chose ticks over a piano roll as "a simpler encoding with ticks that is easier and faster to read".
- Without colour: position against "gray vertical bars that indicate (userdefinable) tolerance zones within which notes should lie".
- Summary: the percentage of notes inside the zone, "because it is easy to understand and visualize". Histograms and density curves were tried too, but "they cannot reveal changes across repetitions".
- A circular version solves one fault of rows: a note near beat 1 lands at the far left when late and the far right when early. It "makes comparison between repetitions harder".
- Where: a chart. One of the participants' ideas for later was "comparison to sheet music" (study results).
- Phone: not covered by the parts we read.
- Next: play the pattern again and compare rows.

### Errors drawn on the score's own notes

Heyen and Sedlmair, "Supporting Music Education through Visualizations of MIDI Recordings" ([arXiv 2603.23631](https://arxiv.org/pdf/2603.23631)).

- Shows: played notes over written ones (figure 2). It fails with many takes, because "drawing all notes leads to over-plotting".
- "The most concise encoding only draws the notes of the ground truth data (Fig. 4). Each note gets colored by the average error of the recorded notes that are matched to it. This allows users to quickly spot the most problematic parts of the piece". The ground truth is the written part. The encoding is colour only.
- Figure 5 is a density curve: "the distribution of time differences between played and matched correct notes for each drum kit component". Early or late shows as a hump to one side of zero.

### A needle in place of colour

Heyen and Sedlmair, augmented reality for drums and guitar ([arXiv 2603.23639](https://arxiv.org/pdf/2603.23639), figure 2).

- "As color perception is limited, we added a tachometer-inspired encoding with a needle that goes straight up for correct hits, towards the left for too soft/early and towards the right for too hard/late."
- Their caution: "A general drawback of live visualizations is that they distract from playing, even if they are glanceable." The design was not evaluated with other users.

### Notes against repetitions

Heyen and others, "Data-Driven Visual Reflection on Music Instrument Practice" ([arXiv 2203.13320](https://arxiv.org/pdf/2203.13320), section 4.1, figure 1a).

- Shows: a heatmap with a row for each note and a column for each repetition, coloured "from dark blue for too early, over white, to dark red for too late". A stripe is a note that stays wrong. It is colour only. "Alternative representations show these colors inside sheet music, either for a single recording or as a mean of multiple."
- The authors say Rocksmith, Yousician and Synthesia "only provide immediate or coarsely aggregated feedback".

### The beat as a circle

Benadon, 2007, Music Theory Online 13(3) ([article](https://mtosmt.org/issues/mto.07.13.3/mto.07.13.3.benadon.php), paragraphs 6 to 13).

- Shows: one point per onset. The angle is the "normalized onset placement within the beat", so a full turn is one beat. The distance from the centre is the interonset interval, the time between one onset and the next.
- It does not start from a grid: "Neither does it presuppose a subdivision metric". Gridlines can be added afterwards. So the plot shows where onsets fall, not how far they are from the written note.
- Its stated limit: "the circle graph can neither relate expressive timing patterns to larger musical structures nor portray the detailed time course of a performance".

### Tempo over time

- Sapp, 2007, draws tempo and loudness per beat as line graphs across a piece ([ISMIR 2007](https://archives.ismir.net/ismir2007/paper/000497.pdf), figure 1). It leaves out "individual note timings" on purpose (section 2).
- Langner and Goebl, 2003, the design behind the Performance Worm, plot "tempo (x axis) versus loudness (y axis)" as a moving dot that leaves a trail ([Computer Music Journal 27(4)](https://iwk.mdw.ac.at/goebl/papers/Langner-Goebl_CMJ2003.pdf)). Smoothing over about a bar removes everything that happens inside a bar. Time is not an axis, so our reading is that a player cannot easily find the bar where something went wrong.

### Glyphs above the bar

Miller and others, 2022, "Augmenting Digital Sheet Music through Visual Analytics", Computer Graphics Forum 41(1), [doi 10.1111/cgf.14436](https://doi.org/10.1111/cgf.14436) ([author copy](https://bib.dbvis.de/uploadedFiles/2021.11_-_Miller_et_al._-_Augmenting_Digital_Sheet_Music_through_Visual_Analytics.pdf), section 4.1, figure 3b).

- A small drawing sits centred above each bar, close to the staff, and never covers the notation. "The vertical space must be adapted to avoid overlapping".
- It describes the composition (harmony, rhythm, melody), not a performance. Only the placement rules carry over.

### Does seeing your timing help?

- Brandmeyer and others, 2011, [doi 10.1007/s00426-010-0291-6](https://doi.org/10.1007/s00426-010-0291-6) ([open copy](https://eprints.whiterose.ac.uk/id/eprint/43005/2/WRRO_43005.pdf)): percussion students copied a teacher with live feedback on style, live feedback on timing and loudness, or none. "neither form of feedback led to significantly smaller timing and dynamics errors". Average timing error was lowest with no feedback (29.7 ms), then 31.1 ms and 34.1 ms. Feedback on style did help students copy the style.
- Sadakata and others, 2008, [doi 10.1080/09298210802322401](https://doi.org/10.1080/09298210802322401): not verified at the source, because the publisher refused our request. The abstract, read through a search engine, says live shapes helped with loudness but not with timing patterns.
- Timmers and others, 2012, doi 10.1525/mp.2012.30.2.187 ([open copy](https://eprints.whiterose.ac.uk/id/eprint/90916/2/Visual%20feedback.pdf)): for the timing of one ornament, "Visual feedback enhanced exploration of temporal characteristics and influenced imitation accuracy". Vertical lines on a left-to-right time axis stayed on screen until the next trial.
- Bégel and others, 2017 ([Frontiers in Human Neuroscience](https://www.frontiersin.org/journals/human-neuroscience/articles/10.3389/fnhum.2017.00273/full)) reviewed 27 rhythm games as training tools: "none of the aforementioned games is satisfying for this purpose".

Our reading: the two studies that found no timing gain tested feedback during playing. None of the four compared live feedback with a picture shown after the take, so the case for "after" is indirect, and they do not say which picture is best.

## Looked for and not found

We found no primary source for these, so do not build on them:

- Yousician showing the words "Early" and "Late". One customer quote on its [sign-up page](https://account.yousician.com/onboarding/start) says the app tells them "if I am early or late", but not how.
- A "Show Misses" switch, an "Early" label or a "!" miss mark in Rocksmith+. None is on the pages linked above.
- A Melodics screen that says whether you rush or drag. It counts early and late notes.
- A timing percentage in Simply Piano.

## What this means for gigbag

Marks on the notation or a chart beside it is the main question. The sources point to a split:

- Marks on the score say where. They suit a class per note, and the reader needs no second axis. The nearest any source comes to an amount on staff notation is a shade of colour for the error.
- A chart says how much and in what pattern. Every source that shows an amount without colour uses a time axis.

Scale decides much of this on a phone. The figures here are our arithmetic, for a drawing 358 px wide (a 390 px phone with 16 px margins):

| Drawing                                         | 8 ms (tight window) | 20 ms (ok window) |
| ----------------------------------------------- | ------------------- | ----------------- |
| One 4/4 bar at 120 bpm, to scale                | 1.4 px              | 3.6 px            |
| One 4/4 bar at 60 bpm, to scale                 | 0.7 px              | 1.8 px            |
| Horizontal axis from -60 to +60 ms, 300 px wide | 20 px               | 50 px             |
| Vertical axis from -60 to +60 ms, 72 px high    | 4.8 px              | 12 px             |

Today's onset lanes draw both dots on the bar's time scale, so on a phone a 20 ms lean is shorter than the radius of the played dot (4.5 px). The printed number does the work there, not the lean.

## Candidate directions

Each uses only the report and the score. Early is left and late is right in all but direction 3. A tap on any mark leads to the common next step: loop that bar, slower.

### 1. Lean marks on the score

- What: a small stroke above each note that was off. It leans left for early and right for late, at a fixed angle for "close" and a steeper one for "off". Notes in the tight window get no mark. A tap gives the milliseconds.
- Borrows: the needle (Heyen and Sedlmair, augmented reality); drawing on the written notes only (their MIDI paper, figure 4); space above the bar that never covers the notation (Miller and others); classes over amounts (Melodics).
- Ours: putting the needle on staff and tab, and marking only the notes that were off.
- Phone: fits wherever the score fits. Sixteenth notes may crowd the marks.
- Weak point: it shows no pattern and no drift. A page of small strokes may be hard to sum up.

### 2. Bar lane with a tolerance zone

- What: today's onset lane with a shaded zone at each written note and a tick for each played one. The zone and the distance are magnified by the same factor, so a tick outside the zone is plainly outside.
- Borrows: tick rows (Heyen and others, "Unhearable", figure 5); Safe Range (Cubase); the piano-roll grid (Ableton Live, Melodics).
- Ours: magnifying the offsets while the notes keep their places. The zone width comes from the report's own windows, which widen for fast notes.
- Phone: one bar per row. Fast notes limit the magnification, because neighbouring zones must not touch.
- Weak point: the smallest step from today, so it may not answer what the current view lacks.

### 3. Offset strip under the staff

- What: a strip below each line of the score, sharing its horizontal positions. Up is late and down is early, on a millisecond axis with a shaded middle zone. A line shows the drift, and a dot shows each note's offset. The distance from dot to line is the placement, the part that is graded.
- Borrows: tempo graphs over a piece (Sapp); tempo set beside the score's bars (Guitar Pro 8); the split between tempo stability and placement (Melodics' article); the zero line (Heyen and Sedlmair, MIDI paper, figure 5).
- Ours: drift and placement in one drawing. We found nothing that does this.
- Phone: about 72 px of height for each line of score, which gives 12 px for 20 ms.
- Weak point: up and down for late and early must be learned, and it breaks the left-right rule of the other directions. The axis needs labels.

### 4. One axis for each rhythm figure

- What: a row for each figure, worst first, with the figure drawn in small notation. Beside it, every time it was played is a tick on one axis from early to late, over the shaded zone. A cluster left of the zone reads as "you rush this figure".
- Borrows: rows and the in-zone percentage (Heyen and others, "Unhearable"); time differences by part (Heyen and Sedlmair, MIDI paper, figure 5); a habit as a repeating shape (Ableton Live grooves).
- Ours: grouping by written rhythm figure, which gigbag already ranks.
- Phone: the best fit of the five. The axis is free of the score, so 20 ms can be 50 px.
- Weak point: it does not say where in the piece, so each tick must lead back to its bar. A short take may have too few repeats to show a cluster.

### 5. Recording with the written notes beneath

- What: the take's loudness across a bar, with the written notes placed below at their written times. A gap between an attack and its note is the offset.
- Borrows: guide notes (Soundslice); the bar grid over a waveform (Guitar Pro 8); marked attacks (Logic Pro).
- Ours: using it to judge playing. In the sources it is for lining up a recording.
- Phone: needs zoom, for the reason in the scale table.
- Weak point: the report stores about 100 loudness values a second, one every 10 ms. That is coarser than the tight window of 8 ms, so the picture can support a grade but not prove it.

### Suggested set to prototype

Directions 1, 3 and 4. They answer different questions: where, how the pulse moved, and which habit to work on. Together they test marks against charts. Direction 2 is the control if the comparison needs one that is close to today's view. Direction 5 is the first to drop.

Considered and left out:

- A beat circle. Plotting distance from the written note on it would be our own change, not Benadon's method, and both Benadon and Heyen report limits that matter here.
- The Performance Worm, because time is not an axis.
- Shading by colour alone, as in Logic 9 and the heatmap, because gigbag never relies on colour alone.
