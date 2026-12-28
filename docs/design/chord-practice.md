# Chord-chart practice

A player plays along to a lyrics chart (ChordPro), and the kit says which of its chords sounded, and when. `charts/chord-practice` is the whole of it; the app records the audio and shows the result.

## What is expected

A chart puts chords over words and usually writes no rhythm, so what is checked is each **chord change**, not each strum. The changes come from the drawn chart (`renderLyrics`), so a transposed chart expects the chords the player sees, and each carries its range in the chart's anchor text.

- A chord written again before another is one change: nothing audible marks the second.
- N.C., and a name that spells no chord (an optional chord in parentheses is one), ask for nothing.
- `x2` on a line plays that line twice. Grading takes time in proportion to the changes times the strums, so a chart may hold at most 2,000 chords, beat slashes and empty bars with its repeats played out (a line without any counts one): ten minutes of 4/4 at 200 bpm with every beat written. `chordPractice` throws a RangeError for a longer one, before it plays out the repeats.
- Tab and phrase lines hold no chords.

## Two modes

The player chooses between them.

- **At the player's own pace** (`followChords`): no click. The changes are matched to what was played in chart order, as many as can be, each at the earliest place that allows it. A skipped chord is missed alone: taking a later one for it would lose every change between.
- **Along a click** (`timeChords`): each change is due on a beat, and reports how early or late it came. It is matched within four beats, between the beats of the changes either side. Both modes match as many changes as possible in chart order, using each strum once. Click mode minimizes the total absolute timing error among equally complete matches; ties use the earliest strum. The kit reports the offset and leaves the tolerance to the app.

Only a chart that bars its chords says which beat each falls on. A line's bars are the cells between its `|` marks. In a bar with beat slashes each chord or slash is one beat; otherwise the bar's chords share it evenly. When a line with chords or words has no bar lines, the chart has no beats (`beats` is null) and offers own-pace practice only: a guessed duration would grade the player against a rhythm nobody wrote.

## When a chord counts

basic-pitch (see [score practice](score-practice.md), "Pitch") lists the notes it heard. Notes starting within 120 ms of each other are a strum, and notes still ringing into it sound in it, so a picked chord counts once its notes ring together. The overtones and stray quiet notes basic-pitch reports are dropped as for any take with no written pitches (the filter shared with `onsetPitches`, [take rhythm](take-rhythm.md), "Pitches").

A strum names a chord when:

- the root and the notes that set it apart all sound, in any octave or voicing (the required tones of `spell`: a plain triad may go without its fifth); and
- the lowest note sounding is one of the chord's own, or for a slash chord its bass.

The second rule tells apart chords that hold one another, such as Am and C. It reads ringing notes too, because basic-pitch often hears a single string struck again while the rest ring.

Among the chart's chords, a strum is taken for those that say most about it, so a D7 is not also heard as a D. A change is where a strum is first taken for the chord.

## Known limits

- An overtone basic-pitch hears nearly as loud as the note under it can still be taken for a played note, and a quiet played note for an overtone.
- A low string basic-pitch misses can leave a higher note lowest, which lets a chord pass for one it holds.
- A bass note of the chord before that still rings below the new chord can hold it back until it stops.
- These rules are not yet tuned on real takes; the test audio is a rendered guitar.
