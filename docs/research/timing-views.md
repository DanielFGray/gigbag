# Prior art: showing a performance's timing against the written notes

Research for `ep-ff780b` (gigbag timing view). gigbag is a kit that hands apps (`giglist`, `dfg.rocks`) a plain JSON report (`TakeResult`) containing per-note `offset`, `drift`, `placement`, `grade`, missed/extra/legato-not-heard states, worst-first `rhythmLabels`, and a 100 Hz loudness `envelope`, drawn beside or on an alphaTab score/tab. Phone width (~390 px) comes first, scaling up to desktop.

## 1. Practice and rhythm apps

### Yousician
- **Primary sources:** Yousician support ("Notation views and note colors", "Latency calibration", "Practice mode: loops, tempo slider, Wait to Play"), [yousician.com](https://www.yousician.com).
- **What it shows:** Per-note hit/miss and early/late judgement in real time. No continuous tempo-drift curve or rhythm-figure breakdown; summary focuses on note accuracy and completion.
- **Notation vs. chart:** Marks the notation / falling-notes highway directly.
- **Without colour:** Displays text labels ("Early", "Late") above/on the note alongside green/red colouring. (In Piano's *Enhanced*/*Colored Sheet* view, colour is already spent on finger numbers 1–5 or hand identity, so timing cannot safely depend on colour alone.)
- **Phone width:** Designed to run on phones and tablets; relies on horizontal scrolling so only a short window of beats is on screen at once.
- **Next action:** Toggle *Wait to Play*, drag start/end sliders on the progress bar to loop a passage with optional 1-bar lead-in, or lower the tempo slider / enable auto-tempo.

### Rocksmith / Rocksmith+
- **Primary sources:** Ubisoft Rocksmith+ support ("Noteway Display / Visual Lag Correction", "Riff Repeater — Show Misses").
- **What it shows:** Per-note hit, miss, and timing alignment against a target strike line on the noteway; no persistent drift plot or rhythm-figure ranking.
- **Notation vs. chart:** Marks the 3D note highway (tab-derived); not a separate analytical chart beside standard notation.
- **Without colour:** Spatial arrival relative to the strike line carries early/late; misses are explicit events that can be toggled off in Riff Repeater when negative clutter breaks flow.
- **Phone width:** Console/PC/tablet-first; a full 6-string highway with lag cues is cramped on narrow portrait screens without aggressive zoom.
- **Next action:** Enter *Riff Repeater*, select a phrase, slow it down, toggle *Show Misses*, and repeat until clean.

### Melodics
- **Primary sources:** Melodics support ("High contrast mode" under Settings → Look and feel; timing feedback and star/score grading articles), [melodics.com](https://melodics.com).
- **What it shows:** Per-note timing category (Perfect, Early, Late, Missed) on the scrolling piano-roll grid, plus a results screen showing overall timing tendency (rushing vs. dragging) and accuracy breakdown. (Long-term Play Time Graph tracks 30-day practice consistency, not per-take microtiming.)
- **Notation vs. chart:** Marks notes directly on its piano-roll grid during play; summarizes tendency on a separate post-take results screen.
- **Without colour:** Standard mode uses colour (green = perfect, orange = early, purple = late, red = missed; blue/yellow for left/right hand in non-timing display). **High Contrast Mode** explicitly replaces those hues with **white notes plus distinct icons** for early, late, perfect, and missed — the clearest commercial example of non-colour timing feedback in practice apps.
- **Phone width:** Desktop/iPad-first; narrow grids require limiting visible pitch lanes or showing a few beats per view.
- **Next action:** Replay the step to improve the rushing/dragging tendency, or move through star thresholds (Bronze–Platinum) and Practice mode.

### Simply Piano (JoyTunes)
- **Primary sources:** Simply Piano app/support (JoyTunes / hellosimply.com) and user-documented MIDI vs. mic behaviour.
- **What it shows:** Aggregate note accuracy (e.g., correct notes / total) and a separate timing percentage measuring rushing/dragging against the backing track, with early/late tracking per note.
- **Notation vs. chart:** Waterfall/scrolling blocks or sheet music with inline pass/miss feedback; summary score is shown after the run.
- **Without colour:** Wait/learning pauses until the right pitch is struck; flow mode evaluates against the moving cursor, though feedback relies heavily on colour and percentages rather than per-note geometric offsets.
- **Phone width:** Runs on phones and tablets in landscape by scrolling a small horizontal slice of music.
- **Next action:** Retry the lesson in slower/wait practice, or connect MIDI to eliminate mic latency errors.

### Drumeo (Musora)
- **Primary sources:** Drumeo metronome/practice guides ([drumeo.com](https://www.drumeo.com)) and Musora/Drumeo Method app docs.
- **What it shows:** Static or scrolling drum notation paired with structured tempo-ramp workouts and metronome modes (subdivisions, displaced/offbeat clicks, gap clicks/silent bars). Drumeo itself teaches **self-audit** (listening/watching where hits land relative to the click) rather than automated per-note ms grading.
- **Notation vs. chart:** Notation paired with a metronome/tempo controller; acoustic drummers drop recordings into a DAW to inspect transients against the grid.
- **Without colour:** Relies on rhythmic notation and metronome placement rather than colour-coded hits.
- **Phone width:** Phone/tablet app works well because notation scrolls cleanly and tempo controls stay minimal.
- **Next action:** Adjust click subdivision or gap bars, slow the tempo, and repeat the exercise.

## 2. Notation tools that show a performance

### Soundslice
- **Primary sources:** Soundslice Help Center ("Syncpoint Editor", "Guide notes", "Automatic syncpoints", "Performances"), [soundslice.com/help/](https://www.soundslice.com/help/).
- **What it shows:** Links real audio/video to notation via **syncpoints** (barline-to-timestamp anchors). The Syncpoint Editor displays **guide notes** (notation markers) embedded directly in the audio waveform, revealing tempo fluctuations (*rubato*) as stretched or compressed spacing. It does not automatically grade student ms errors; teacher feedback is timestamped comments on uploaded student performances.
- **Notation vs. chart:** **Both, bar-aligned.** The score highlights in real time while the waveform strip underneath holds the guide notes.
- **Without colour:** Position of barline triangles and guide notes on the waveform reads timing directly without colour.
- **Phone width:** Responsive web player fits phones well for notation + loop controls; the dense waveform Syncpoint Editor is aimed at desktop.
- **Next action:** Click any note to jump, drag across notation to loop a section, slow playback without pitch shift, or review a teacher's timestamped comment.

### Songsterr
- **Primary sources:** Songsterr product/practice docs (interactive tab player, Plus practice features).
- **What it shows:** Written notation only, synchronized to its synthesized/backing audio. **No active timing or pitch feedback** — it does not listen to the mic or MIDI.
- **Notation vs. chart:** Notation only, with a moving playback cursor.
- **Without colour:** Not applicable to timing errors; cursor position is the sole time reference.
- **Phone width:** Strong mobile UX: horizontal bar scrolling, compact tab, simple loop/speed controls.
- **Next action:** Select bars to loop, adjust speed, or mute/solo tracks to practise by ear.

### Guitar Pro 8
- **Primary sources:** Arobas Music Guitar Pro 8 documentation ("Audio track & sync points", "Speed settings / Progressive speed"), [guitar-pro.com](https://www.guitar-pro.com).
- **What it shows:** Imported audio waveform placed in a panel below the score. Global shift aligns the first downbeat; **Sync Points** (triangle markers) anchor barlines to waveform transients, letting the score follow human tempo drift. No automated per-note timing grade.
- **Notation vs. chart:** **Chart below the notation**, bar-aligned.
- **Without colour:** Triangle sync markers and waveform peaks carry alignment directly without colour.
- **Phone width:** Desktop tool (mobile Guitar Pro apps are simpler viewers/players without the full sync-point editor).
- **Next action:** Convert sync points to tempo automation, isolate tracks, loop a 2–4 bar range, and run the **Progressive Speed Trainer** (start %, end %, repetitions, increment %).

## 3. DAW timing views

### Ableton Live
- **Primary sources:** Ableton Reference Manual (MIDI Note Editor grid, Quantize settings, Groove Pool, Audio Clip Warp Markers), [ableton.com](https://www.ableton.com).
- **What it shows:** Exact visual offset of every MIDI note start or audio transient against an adaptive subdivision grid, plus reusable **Groove** timing/velocity templates (`.agr`) and Warp Markers that expose drift as stretch/compression between anchors.
- **Notation vs. chart:** Piano roll / waveform timeline against vertical grid lines (no standard notation staff).
- **Without colour:** **Pure geometry.** Early sits left of the grid line; late sits right of it. Amount of offset is directly proportional to horizontal distance.
- **Phone width:** Desktop-only; full piano rolls need panning/zooming, though a zoomed 1-bar slice translates well to narrow screens.
- **Next action:** Apply partial quantize (e.g., 50% Amount), drag warp markers, or apply a Groove Pool template.

### Logic Pro
- **Primary sources:** Apple Logic Pro documentation (Piano Roll Quantize, Flex Time, Groove Tracks, Smart Tempo), [support.apple.com](https://support.apple.com).
- **What it shows:**
  - **Piano Roll Quantize:** Note offset vs. grid with *Strength*, *Swing*, and *Q-Range*.
  - **Flex Time:** Thin grey transient markers vs. draggable orange flex markers. Background shading shows **compression (green, sped up)** and **expansion (orange/red, slowed down)** against unmodified (white/default).
  - **Groove Track:** Locks follower tracks to a master track's microtiming.
  - **Smart Tempo:** Detects tempo drift across free-form performances and plots a global Tempo Track.
- **Notation vs. chart:** Separate editors (Piano Roll, Audio Track Editor, Tempo Track).
- **Without colour:** Transient/flex marker positions and spacing carry direction; green/orange shading adds fast scanning for stretch amount.
- **Phone width:** Desktop/iPad Pro-class UI; Smart Tempo / Flex overview strips are only legible when showing a few bars.
- **Next action:** Drag a flex marker, tweak quantize strength, or edit downbeat/beat anchors in Smart Tempo.

### Cubase
- **Primary sources:** Steinberg Cubase Manual ("Quantize Panel", "Groove display", "AudioWarp Quantize", "Safe Range"), [steinberg.help](https://www.steinberg.help).
- **What it shows:** A central **grid/groove display** inside the Quantize Panel showing target timing positions derived from a MIDI part or hitpoint-analyzed audio. Key concept: **Safe Range** (a tick window around each grid point where events are left untouched so natural microtiming survives).
- **Notation vs. chart:** Separate floating panel paired with the sample/MIDI editor.
- **Without colour:** Vertical tick positions in the grid display show deviation direction and magnitude geometrically.
- **Phone width:** Desktop-only.
- **Next action:** Adjust Position %, Velocity/Length transfer, Safe Range, or apply AudioWarp Quantize to snap audio transients.

### REAPER
- **Primary sources:** Cockos REAPER documentation & Dynamic Split / Stretch Markers workflow, [cockos.com](https://www.cockos.com).
- **What it shows:** **Dynamic Split** detects transients and places **Stretch Markers** directly on the waveform; quantizing moves markers toward the project timing grid and visually indicates local stretch ratio.
- **Notation vs. chart:** Waveform timeline with embedded markers.
- **Without colour:** Marker offset from vertical grid lines reads early/late directly.
- **Phone width:** Desktop-only.
- **Next action:** Adjust transient threshold/gate, quantize stretch markers to the grid, or manually drag markers.

## 4. Published work on visualising musical timing

- **Dixon, S., Goebl, W., & Widmer, G. (2002).** *"The Performance Worm: Real time visualisation based on Langner's representation."* *Proceedings of the International Computer Music Conference (ICMC)*. And **Langner, J., & Goebl, W. (2003).** *"Visualizing expressive performance in tempo-loudness space."* *Computer Music Journal*, 27(4), 69–83.
  - **What it shows:** Continuous trajectory of **tempo (x-axis) vs. loudness (y-axis)** with a fading trail ("worm"). Separates macro phrasing/drift from single-note mistakes.
  - **Notation vs. chart:** Separate 2D space, not on the score.
  - **Without colour:** Trajectory position and trail geometry carry the entire signal.
  - **Phone width:** Very compact (one square plot fits 390 px easily), though it hides *which bar or note* had an error unless linked back to the score.
  - **Next action:** Compare shapes across performances or spot phrase-level rushing/dragging.

- **Sapp, C. S. / CHARM Mazurka Project (2007–).** Beat-level timing and **tempo curves** across aligned recordings (Humdrum/score-aligned), plus *MazurkaBL* datasets.
  - **What it shows:** Per-beat tempo (BPM) or inter-beat interval (IBI) plotted horizontally over bars/beats, making gradual speed-up, ritardando, and bar-level rubato immediately visible.
  - **Notation vs. chart:** Separate time-series curve aligned by bar/beat.
  - **Without colour:** Line height relative to a reference tempo line encodes rushing (above) vs. dragging (below) with zero colour needed.
  - **Phone width:** Fits 390 px cleanly as a compact sparkline/strip chart per phrase or whole take.
  - **Next action:** Locate the bar where tempo bends away from the target and practise that transition.

- **Benadon, F. (2007).** *"A Circular Plot for Rhythm Visualization and Analysis."* *Music Theory Online*, 13(3).
  - **What it shows:** Cyclic/polar plot mapping beat subdivisions and micro-rhythmic deviations around a circle (e.g., swing ratios, systematic early/late offbeats across repeated bars).
  - **Notation vs. chart:** Separate summary chart aggregating repeating beat positions.
  - **Without colour:** Angle from the straight subdivision ray encodes early/late direction and magnitude directly.
  - **Phone width:** Naturally phone-friendly — a single compact circle summarizes an entire take's recurring rhythm feel/figure bias.
  - **Next action:** See whether an entire figure (e.g., the `&` of a beat or a triplet) systematically rushes or drags, independent of one bad bar.

- **Sadakata, M., Hoppe, D., Brandmeyer, A., Timmers, R., & Desain, P. (2008).** *"Real-Time Visual Feedback for Learning to Perform Short Rhythms with Expressive Variations in Timing and Loudness."* *Journal of New Music Research*, 37(3). DOI: [10.1080/09298210802322401](https://doi.org/10.1080/09298210802322401).
  - **What it shows:** Abstract real-time visual feedback comparing played vs. target timing and loudness deviations on short rhythms.
  - **Key finding:** Visual feedback helps learners control dynamics, while microtiming precision is harder to read/correct in real time because sensorimotor timing demands leave little spare attention — favouring **simple, post-take/summative** representations for timing errors.

- **Brandmeyer, A., Timmers, R., Sadakata, M., & Desain, P. (2011).** *"Learning expressive percussion performance under different visual feedback conditions."* *Psychological Research*, 75, 107–121.
  - **What it shows:** Controlled comparison of visual feedback layouts for learning percussion timing/expression.
  - **Key finding:** Feedback design (what is mapped and how densely) directly affects whether learners internalize rhythm or chase visual cues superficially.

- **Bégel, V., Di Loreto, I., Seilles, A., & Dalla Bella, S. (2017).** *"Music Games: Potential Application and Considerations for Rhythmic Training."* *Frontiers in Human Neuroscience*, 11, 273.
  - **Key finding:** Reviews serious music games for rhythmic training; emphasizes precise, unambiguous timing feedback tied to the beat and adaptive difficulty/tempo as requirements for transfer to real playing.

- **Miller, M., Fürst, H., Hauptmann, H., Keim, D. A., & El-Assady, M. (2022).** *"Augmenting Digital Sheet Music through Visual Analytics."* *Computer Graphics Forum*, 41(1). DOI: [10.1111/cgf.14436](https://doi.org/10.1111/cgf.14436).
  - **What it shows:** Framework for overlaying compact data-driven glyphs directly onto Common Music Notation (CMN) rather than divorcing analysis from the score.
  - **Without colour:** Combines glyph shape/geometry with optional colour, keeping one reading surface.
  - **Phone width:** Only stays legible on a phone if glyphs per note are minimal and detail opens on tap.

## 5. Summary comparison

| Tool / Paper | Per-note offset | Drift / tempo | Rhythm figures | Where drawn | Early/late without colour | Phone width (390 px) |
|---|---|---|---|---|---|---|
| Yousician | Early/Late/Miss | No | No | On notation / scroll | Text ("Early"/"Late") | Good (scrolling slice) |
| Rocksmith+ | Hit/Miss + lag | No | No | 3D highway | Position vs. strike line | Cramped portrait |
| Melodics | Early/Late/Perf/Miss | Overall tendency | No | Piano roll + summary | **High Contrast icons** | Needs zoom |
| Simply Piano | Aggregate % | No | No | Scroll / sheet + % | Wait mode / text % | Good (landscape) |
| Drumeo | Self-audit | Click/gap drills | Exercises | Notation + click | N/A | Good |
| Soundslice | Syncpoint guide notes | Rubato spacing | No | Score + waveform strip | Marker position | Player good; editor desktop |
| Songsterr | None | None | None | Notation only | N/A | Good |
| Guitar Pro 8 | Syncpoint markers | Tempo automation | No | Score + waveform panel | Triangle markers | Desktop |
| Ableton / Logic / Cubase / REAPER | Exact vs. grid | Tempo/warp track | Groove template | Grid / waveform | **Horizontal offset** | Desktop (1-bar zoom fits) |
| Performance Worm (2002/03) | No | Tempo × loudness | No | Separate 2D space | Path geometry | Fits, lacks bar link |
| Sapp / Mazurka curves | Beat-level | **Tempo curve** | No | Separate strip | Line above/below ref | Good sparkline |
| Benadon (2007) | Aggregated | No | **Beat-position cycle** | Separate polar plot | Angle from ray | **Very compact** |
| Miller et al. (2022) | Per-event glyph | Optional | Optional | **On the score** | Glyph shape + position | Only if sparse |

## 6. Candidate directions for gigbag

Each direction consumes only `TakeResult` + score (no re-alignment), works without colour, and targets 390 px first scaling up to desktop.

1. **Notation-native offset ticks + tap detail** *(borrows from Miller et al. 2022, Melodics High Contrast Mode, Yousician)*
   - Keep the alphaTab score/tab as the single timeline. Draw a tiny horizontal lollipop/tick directly under or above each notehead/fret leaning left (early) or right (late) with length scaled to `placement` (clipped to the beat space), distinct shapes for missed (`✕`), extra (`+`), and legato-not-heard (none). Tapping a note or bar opens its exact ms, drift, and a one-tap loop control.
   - **Tradeoff:** One picture to read; tight when bars hold dense 16ths on a 390 px phone.

2. **Two-strip bar card: drift sparkline + zoomed onset lane** *(borrows from Sapp/Mazurka tempo curves, Guitar Pro 8 / Soundslice bar-aligned strip, DAW grid offsets)*
   - Top: a compact full-take **drift curve** (per-bar student pulse vs. zero click line, clickable to jump/loop) so gradual speed-ups and recovered slips jump out immediately. Below: one bar at a time (carousel/swipe on phone, grid on desktop) showing hollow written vs. filled played markers joined by a horizontal stem against grid ticks, with ms only on outliers.
   - **Tradeoff:** Two things to scan, but zero clutter at 390 px and clearest reading of `drift` vs. `placement`.

3. **Rhythm-figure bias wheel (Benadon clock) + worst-first loop chips** *(borrows from Benadon 2007, gigbag's `rhythmLabels`, Sadakata et al. 2008 summative principle)*
   - Lead with *what to practise next*: worst-first chips for recurring `rhythmLabels` (e.g., `16th 'a' — rushes ~28 ms`) paired with a compact **polar beat clock** plotting every played note's `placement` offset around its beat subdivision ray. Tapping a chip jumps to and loops an example bar in the score.
   - **Tradeoff:** Best for diagnosing systemic groove/figure bias across a whole take on a tiny screen; hides the bar-by-bar timeline unless paired with a score jump.

4. **Notation-colourless icon badges + "worst spots" triage list** *(borrows from Melodics High Contrast Mode, Yousician practice loop, Sadakata et al. 2008)*
   - Keep the score quiet: mark only **out-of-band** notes (missed `✕`, early chevron `‹`, late chevron `›`, extra `+`) — never tight/ok notes — directly on the score/tab, and put a ranked list of the 3 worst bars beneath it with plain-text summaries ("Bar 4: dragged ~38 ms · 2 late offbeats — Loop").
   - **Tradeoff:** Fastest to read right after a take on a phone; sacrifices fine ms inspection unless a detail drawer is opened.

5. **Mirrored waveform/envelope + guide-note pin strip (DAW/Soundslice hybrid)** *(borrows from Soundslice Syncpoint guide notes, Logic Flex Time / REAPER stretch markers, Cubase Safe Range)*
   - Keep gigbag's 100 Hz `envelope` as the visual bed per bar, overlay vertical written grid lines shaded with the tolerance band (Cubase's **Safe Range** metaphor), and pin detected onset markers with horizontal stems showing early/late shift from the grid.
   - **Tradeoff:** Best for verifying *whether the grader heard the attack accurately* (especially during real-take tuning and edge cases); noisier for a beginner than discrete onset markers.
