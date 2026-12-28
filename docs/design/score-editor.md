# Score editor

The engine of the notation editor: commands on alphaTab's score model, with a branching undo history (`src/editor/`). It serves the notation view only. The chart view has its own undo.

## Authored and derived state

alphaTab's score model mixes two kinds of state in the same objects.

- **Authored** state is what a person or a file wrote: the beats of a voice, a fret, a hammer-on mark.
- **Derived** state is what `score.finish` works out from it: indexes, previous and next links, positions in ticks, slur objects.

`score.finish` also changes authored state, on notes an edit never named. It takes the hammer-on, slide or tie off a note whose other end went, and gives a tied note the fret of its origin. So a command cannot know its own inverse.

## Exact undo

- A command only makes its change. It has no inverse.
- The editor keeps a record of the score's authored state: the field values of every object the score reaches. After a command and `score.finish`, `ScoreEditor.do` compares the score with the record. The history node keeps the difference, both ways, and the record takes the new values.
- The comparison reads every authored field of the score once. It copies only the fields that differ, so the memory an edit takes follows the size of the edit and not of the score.
- Undo and redo write a side of that difference back, then settle the score. The record then reads again only the objects those differences name.
- A jump walks up from both nodes to the one they share. It writes the differences it crosses and settles once, so one step costs the same however long the history is.
- The difference refers to objects by identity. A redo gives back the bar an edit made, not a copy, so a later edit that holds one of its beats still applies.
- When a command throws, or alphaTab cannot finish the result, the same difference puts the score back.
- Only fields the edit changed are written back.

Limits of the record:

- Every change must go through `do`. A change made to the score directly is found by the next comparison, so it counts as part of the next edit.
- Bytes (a backing track's audio) are one value. A command replaces the array. The record does not see a write into the array, because that would mean a copy and a comparison of the audio on every edit.
- An object must keep the fields it has. The record sees a field a command adds. It does not see a field deleted and another added in one edit.

## Settling

`score.finish` is written for a score fresh from an importer. On an edited score it leaves old links in place. `settle` clears the derived state first, and sets each object's index and parent from the list it is in, so a command only changes lists and values.

- One table in `settle.ts` names the derived fields. `settle` resets them and the history skips them. Check it when alphaTab's version changes. A field missing from it is recorded, which costs memory and not exactness.
- A tie or slide along one string is found again after each edit, so a note put between its ends becomes the new end. This is what alphaTex means by the same text. Links that only a file can make (MusicXML ties, slides and slurs between other notes) stay until one of their ends goes.
- alphaTab keeps a fermata on its beat and on the bar, by tick, and `finish` gives the bar's fermata to every later beat on that tick, in other voices and tracks. Those beats show the fermata and do not own it. `liftFermatas` leaves it on the first beat that holds it, in the order `finish` goes, and takes it off the bar and the other beats around an edit. So the fermata moves with that one beat, and the other tracks show it only where a beat of theirs is on its tick, as the same alphaTex would read.

## Rules the commands add

- A voice always has a beat, because alphaTab cannot finish one without. Removing the only one leaves a full-bar rest.
- alphaTab keeps the song's starting tempo and instruments in the first bar. Inserting or removing the first bar carries them over.
- A tied note cannot be given a fret: it has its origin's.

## Tab entry

`tab-session.ts` is the keyboard tab editor without its view: a cursor over one stringed staff and what each key does there. It changes the score only through `ScoreEditor`, so it has no undo of its own. It keeps, for each history node it made, where the cursor was before and after the edit. The second digit of a two-digit fret is its own edit, marked as joined, and undo and redo cross both.

The techniques a key toggles are one table (`tab-techniques.ts`) that the key map, the toolbar and the session read.

## Cost

An edit settles the score once and compares it with the record once. Both read the whole score, and the comparison takes two to four times as long as the settle. An undo, a redo and a jump of any length settle once and compare nothing.

Measured with 8 tracks, 200 bars and 25,600 notes (Bun, a desktop under load from other work, median of 40 edits and 20 undos): the settle alone 61 ms, an edit 170 ms, an undo 39 ms. The engine before this record copied the whole score twice for each edit: 483 ms an edit and 65 ms an undo in the same run. Of the settle, alphaTab's `finish` is about half and the reset of derived fields the rest.

To make an edit of a long score cheaper, the settle and the comparison would both have to cover only the bars an edit can reach. That needs a rule for how far `finish` carries a change (a chain of ties can cross the whole song), and a gap in that rule would cost exactness. The whole-score comparison has no such rule: a field it does not know is compared like any other.

A key that changes the score in the tab editor costs one edit, one export of the whole score to alphaTex (the `onChange` text) and alphaTab's redraw of the track. All three grow with the length of the score, and the edit and the export with every track in it. Measured with two tracks of eighth notes (Bun, the same kind of desktop, median of 30 fret keys), edit + export: 4 bars 0.7 + 0.5 ms, 100 bars 10 + 3 ms, 300 bars 17 + 4 ms. The redraw is not in these figures; `bun run e2e:editor` measures it on a two-bar score only. The editor keeps the last 32 texts it wrote, to know one the app hands back, so that memory grows with the score's length too (about 62 KB a text at 300 bars).
