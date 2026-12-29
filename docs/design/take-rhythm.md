# Take rhythm

`readTake` (charts/take) turns the note times of a recording played to the click into a rhythm: a slash staff in alphaTex, in the meters of the bars played. The notes say when; the reading decides which grid each beat was played on. Each written note then gets its pitches (see Pitches), and the whole is written as tab (see Tab).

## Beats and grids

- A beat is a quarter note. In a meter counted in 8ths or 16ths, the beats come from the bar's beat groups (`beatGroups`): 7/8 as 2+2+3 is two quarters and a dotted quarter. A group that quarters do not fill, such as a dotted beat, is one beat and stays on 16ths. No beat crosses a bar line, because no tuplet value can.
- A quarter beat is read on 16ths, triplet 8ths, quintuplet 16ths or sextuplet 16ths. A whole bar can be read as 3 or 5 even pulses, where an undotted value writes them (five over a 4/4 bar is quarter notes with `tu 5`). Three over 3/4 is the meter itself, so it is not offered.
- A tuplet is written only when a note needs it. A beat whose notes all sit on 16ths is written plainly.

## The choice

The grids of the whole take are chosen together, as the least-cost path through its beats. Each cost stands for how unlikely something is:

- A note costs its distance from the nearest point of the grid, up to a limit.
- A note close after another costs the gap between them instead, when that is cheaper. It is then a string of the same strum. The grid decides: two notes 60 ms apart are a strum on 16ths, and can be two notes of a sextuplet.
- A tuplet costs each of its points that has no note.
- A change of grid costs a fixed amount. A lone tuplet pays it going in and coming out; a run of tuplets pays it twice in all.

One stray note can never pay for a tuplet: the limit on a note's cost is below the price of two changes and a silent point. The constants, and the simulated takes that set them, are described in the code. In those simulations straight takes read about as well as with every note rounded to a 16th, or better: the one lower cell was sparse 16ths at 84 BPM with 15 ms of spread, 99 of 100 takes right against 100.

The delay is found with the same costs: of the delays within half a 16th of the expected one, the one with the cheapest reading wins. A mean offset from the 16th grid would not do, since a tuplet's notes fall evenly around it.

`shift` moves the notes before the grids are chosen. A take heard a 16th late has its tuplets cut by the beat, and moving it back must let them be found.

## Unsure beats

A beat is unsure when a reading that puts its notes elsewhere costs little more than the chosen one. `readTake` reports these beats in `unsureBeats`; the notation editor's review of a take lists and marks them (see Review).

## Pitches

`onsetPitches` (charts/onset-pitches) gives each written note its pitches: a single note, a two-note shape or a chord of three or more. It takes the note times `readTake` reports (`onsetsMs`) and the notes basic-pitch transcribed from the take's audio (`transcribeTake`, the worker score practice uses), both on the same clock: `transcribeTake` removes the measured latency, so the caller removes it from `onsetsMs`.

basic-pitch also reports overtones of the notes played, as notes of their own:

- On a single-line instrument (bass, voice) each onset keeps its loudest note.
- Otherwise a note an overtone above a kept one is dropped when it is quiet enough. An octave is dropped only when well under the lower note's loudness, because played octaves are common and mostly louder than their overtones. The other overtones are dropped whenever they are quieter than the lower note: they reach nearly its loudness, and each would change the chord's name.
- A note far quieter than the onset's loudest is dropped, whatever its interval: the model also reports stray notes that are no overtone.

The model writes a semitone step, a slur or a repeated note as one note going on. An onset with no note starting at it takes the notes sounding through it, at the pitch their contour has there.

Limits, measured on SoundFont renders (the thresholds await the real-take set):

- A quiet played octave reads as an overtone, and a loud octave overtone as a played note: the two overlap, and neither loudness nor length tells them apart.
- In a chord of five or six notes the model often reports nothing for the upper strings.
- The release of the note before can be heard as a new note.

Drum takes need a model that tells the drums apart; there is none here.

## Tab

`takeTab` (charts/take-tab) writes a reading as a tab staff: the rhythm of the slash staff, the pitches of each note, a string and fret for each, and the [name of each chord](#chord-names) above it. The slash staff says when a note was attacked. The tab also says when it stopped.

### Note ends and rests

A note's end is where basic-pitch stops hearing the last of its pitches (`soundsMs`). Where that is a 16th or more before the next note (or the end of the bar), the note is written to the grid point nearest its end, on the grid of its beat, and a rest follows. A shorter gap is how a player lets a note go, so the note holds. A note longer than one value continues as tied notes.

The model hears a note as long as it sounds, release included. On the SoundFont renders a note's end is at most about 40 ms early and up to 250 ms late. So a rest is written where there is one to hear, often shorter than the score had it, and a short rest after a ringing note reads as held.

An onset with no heard pitch is a dead note, held to the next note.

### Strings and frets

`fingering` (charts/fingering) chooses them for the whole take together, as the least-cost path through the hand positions that can play each note or chord. It costs moving the hand, moving across strings, stretching past a power chord's two frets, skipping a string, and playing high on the neck. A shape past four frets or four fingers is used only when nothing else holds the notes. Several paths often sound the same pitches: where a fretted note and an open string tie, the tab may not be the one the player used.

A note with no pitch to play does not move the hand. The tuning is the track's. Pitches it cannot hold together are left out and reported in `leftOut`, lower pitches kept.

## Chord names

`nameChord` (charts/chord-name) names a set of three or more notes. `takeTab` writes the names above the tab's chords, and `takeTex` (charts/take) above a slash staff's notes, both in alphaTex's `ch` beat property. A name is written where it changes the chord sounding, as in worked-out chords: a note with no name does not end a chord, and a power chord on its root is no change.

The namer is the reverse of `spell`: it spells every root with every quality it knows and takes the simplest spelling that holds exactly the notes heard. Simplest means, in cost: a plainer suffix, fewer tones the name has and the notes lack (a missing 5th costs most), and the root in the bass. So C E G A is C6 over a C and Am7 over an A. On a tie the root nearest above the bass wins. A lowest note outside the chord above it is a slash bass (C/D), when every tone of that chord sounds, in three notes or more.

Altered chords (7b9, 7#5) are not in the list: their notes get no name, or the name of a chord over a bass outside it. A 7th chord played without its 3rd, a common guitar shape, gets no name either (E B D, C G Bb). The song's key is not used, so roots and sharps or flats are spelled as charts usually write them.

## Limits

- At fast tempos a tuplet and its 16th neighbours are closer than a player's timing. From about 180 BPM a lone triplet among 16ths reads as 16ths, usually with a flag. A longer run is read as triplets.
- Swung 8ths carry one note a beat of evidence. They read as triplets at medium tempos in a long enough run, and as straight 16ths at fast ones.
- How loud a note was is not used. Its time decides the grid.

## Review

The notation editor shows a take's draft before any of it reaches the score (editor/take-review). `draftTake` (charts/take-draft) is the one reading behind it: `readTake` over exactly the bars the take was played over (`barCount`), pitches, and tab, loaded as a score of those bars alone.

A correction is a value the draft is read from again, not an edit of the draft: the shift, a grid for a beat (`grids`), and per note a shape or chord name (`TakeFix`). A fix is keyed by the note's recorded time, so it stays on its note when a shift or another grid moves it.

Accepting a bar is one editor command (`writeBar`), so the score's own history undoes it. It replaces the bar's first voice, brings chord names with it, and remakes ties across the bar lines where both sides hold the note.

The take under review is kept in IndexedDB (editor/take-store), one per key the app gives, and nothing sends it anywhere. The stored take includes the heard pitches, selected note and corrections so closing the review, changing tracks or reloading keeps the work. Deleting or replacing the take removes these values with the audio. Each kept take has an id, and a correction or a delete changes the record only while it still holds that take: a tab left open on a take that another tab deleted or recorded over says so, and changes nothing kept. The rhythm reader supports a single tempo per take; the review alerts the player when the selected bars change tempo.
