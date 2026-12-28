# Score editor

The engine of the notation editor: commands on alphaTab's score model, with a branching undo history (`src/editor/`). It serves the notation view only. The chart view has its own undo.

## Authored and derived state

alphaTab's score model mixes two kinds of state in the same objects.

- **Authored** state is what a person or a file wrote: the beats of a voice, a fret, a hammer-on mark.
- **Derived** state is what `score.finish` works out from it: indexes, previous and next links, positions in ticks, slur objects.

`score.finish` also changes authored state, on notes an edit never named. It takes the hammer-on, slide or tie off a note whose other end went, and gives a tied note the fret of its origin. So a command cannot know its own inverse.

## Exact undo

- A command only makes its change. It has no inverse.
- `ScoreEditor.do` reads the authored state before the command and compares it after `score.finish`. The history node keeps the difference, both ways.
- Undo and redo write a side of that difference back, then settle the score.
- The difference refers to objects by identity. A redo gives back the bar an edit made, not a copy, so a later edit that holds one of its beats still applies.
- When a command throws, or alphaTab cannot finish the result, the same difference puts the score back.
- Only fields the edit changed are written back, so an undo does not touch what an app set elsewhere (a mixer level).

## Settling

`score.finish` is written for a score fresh from an importer. On an edited score it leaves old links in place. `settle` clears the derived state first, and sets each object's index and parent from the list it is in, so a command only changes lists and values.

- One table in `settle.ts` names the derived fields. `settle` resets them and the history skips them. Check it when alphaTab's version changes. A field missing from it is recorded, which costs memory and not exactness.
- A tie or slide along one string is found again after each edit, so a note put between its ends becomes the new end. This is what alphaTex means by the same text. Links that only a file can make (MusicXML ties, slides and slurs between other notes) stay until one of their ends goes.
- alphaTab keeps a fermata on its beat and on the bar, by tick. `liftFermatas` takes it off the bar around an edit, so it moves with its beat.

## Rules the commands add

- A voice always has a beat, because alphaTab cannot finish one without. Removing the only one leaves a full-bar rest.
- alphaTab keeps the song's starting tempo and instruments in the first bar. Inserting or removing the first bar carries them over.
- A tied note cannot be given a fret: it has its origin's.

## Cost

An edit reads the whole score twice and finishes it once. An undo, a redo and a jump of any length each finish it once. With 8 tracks, 200 bars and 25,600 notes, an edit takes about 0.2 s and a jump about 0.03 s (Bun, desktop). If editing large scores feels slow, the two reads are the place to look.
