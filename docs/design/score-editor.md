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
- alphaTab counts the ids of bars, voices, beats and notes from 0 again for each score it loads, and the Guitar Pro exporter finds notes by id. So `settle` numbers them itself, and no two objects of one score share an id.
- A tie or slide along one string is found again after each edit, so a note put between its ends becomes the new end. This is what alphaTex means by the same text. Links that only a file can make (MusicXML ties, slides and slurs between other notes) stay until one of their ends goes.
- alphaTab keeps a fermata on its beat and on the bar, by tick, and `finish` gives the bar's fermata to every later beat on that tick, in other voices and tracks. Those beats show the fermata and do not own it. `liftFermatas` leaves it on the first beat that holds it, in the order `finish` goes, and takes it off the bar and the other beats around an edit. So the fermata moves with that one beat, and the other tracks show it only where a beat of theirs is on its tick, as the same alphaTex would read.

## Rules the commands add

- A voice always has a beat, because alphaTab cannot finish one without. Removing the only one leaves a full-bar rest.
- alphaTab keeps the song's starting tempo and instruments in the first bar. Inserting or removing the first bar carries them over.
- A tied note cannot be given a fret: it has its origin's.
- A moved note takes the place of a note already on its new string.

## Hit testing

`hitScore` (`src/editor/hit.ts`) answers what a point of the drawn score means: the bar and the notation drawn there, the beat's column, the string of a tab or the step of a staff, and where a new beat would go. An empty string or line is a position like any other. alphaTab's `getBeatAtPos` answers with a beat only.

It reads alphaTab's bounds lookup. Where the lines of a bar are, and whether the bar's box is the score or the tab of its staff, only the drawing code knows, so the fork adds both to the lookup (`BarBounds.staffLines`, from `1.9.0-dfg.3`).

A step is counted as `InstrumentArticulation.staffLine` is, so a drum hit's step is its articulation's. The drum lines are 5 to 9 pixels apart at scale 1, too close for a finger to choose a piece by height.

## Drawing an edit

After an edit the host draws again with `api.render`. With `{ firstChangedMasterBar, reuseViewport: true }` alphaTab lays out again only from the system that holds that bar (page layout with lazy loading). The bar to pass is the first one the edit's `ScoreChange` reaches, which can lie before the one the command named: `finish` takes a hammer-on off the note before a removed one. `TabEditor` does not pass it yet: it draws the whole score again with `api.renderScore`, and finds what a click is on with its own reading of the tab staff, not `hitScore`.

Measured with `bun run bench:render`: Chromium 390 px wide, tablature, alphaTab's worker on, median of 9, a desktop under load from other work. Milliseconds for all of it drawn again, then from the edited bar on:

| Score              | Edit in the middle | Edit in the last bar | Middle, CPU 4x slower |
| ------------------ | ------------------ | -------------------- | --------------------- |
| 32 bars, 1 track   | 15, 11             | 13, 7                | 74, 38                |
| 200 bars, 1 track  | 64, 48             | 48, 31               | 120, 129              |
| 200 bars, 4 tracks | 159, 145           | 185, 107             | 277, 257              |

An edit in the first bar costs the same both ways. The kit adds no narrower re-layout: redrawing one system alone would have to know that no later system moves and no tie or slur into it changes, and drawing a long score costs about as much as the engine's own work on an edit (below).

## Note entry

`entry-session.ts` is an editor without its view: a cursor over one tab or drum staff and what each key or button does there. The cursor is on a beat and a row (`rows.ts`): a string of a tab staff, or a piece of a drum staff. The two staves differ only in how a row finds and writes its note, so the keyboard tab editor and the notation editor share the session. It changes the score only through `ScoreEditor`, so it has no undo of its own. It keeps, for each history node it made, where the cursor was before and after the edit. The second digit of a two-digit fret is its own edit, marked as joined, and undo and redo cross both.

The techniques a key toggles are one table (`tab-techniques.ts`) that the key map, the toolbars and the session read.

## The two editors

Both draw with `use-score-surface.ts`, which finds the slot under a point with `hitScore` and places the cursor from the staff lines. `TabEditor` takes alphaTex and hands alphaTex back. `NotationEditor` takes the score object, because alphaTex does not keep all of a Guitar Pro file.

- The pad has two placements, by the note or docked under the score (the touch prototype's result). By the note it goes beside the cursor where it fits and under the bar where it does not.
- After each action the page scrolls, only as far as needed, to show the cursor above the docked pad, or the whole pad where it floats.
- A tap acts when the finger lifts, so a swipe scrolls the page. A press on a placed note holds the page still, and the move becomes a drag.
- A drum drag changes the beat only: drum lines are 5 to 9 pixels apart, too close for a finger to choose a piece by height. A tap takes the piece from the note head it hits, else from the line.
- A drum piece's row comes from the kit, and from the staff itself for any other articulation a file uses, so every piece the staff plays has a row. Each row has its own name, from a table in `rows.ts`.
- The session edits the first voice only. A hit in a second voice is drawn but reads as not hit, and its piece's button writes another hit in the first voice. Many Guitar Pro drum parts keep the feet in the second voice.
- A pasted bar goes after the cursor's bar, so it overwrites nothing. The copy is the score in alphaTab's plain form, and each paste reads new objects from it.
- A bar written over another (`writeBar`, as accepting a bar of a recorded take does) replaces the first voice only, keeps the bar's time signature and refuses a copy in another one, and keeps the bar's automations (instrument and mix changes) and none of the copy's. A tie into the bar stays where the bar before ends on the note; a tie out of it is there only where the copy has one and both sides hold the note.

## Cost

An edit settles the score once and compares it with the record once. Both read the whole score, and the comparison takes two to four times as long as the settle. An undo, a redo and a jump of any length settle once and compare nothing.

Measured with 8 tracks, 200 bars and 25,600 notes (Bun, a desktop under load from other work, median of 40 edits and 20 undos): the settle alone 61 ms, an edit 170 ms, an undo 39 ms. The engine before this record copied the whole score twice for each edit: 483 ms an edit and 65 ms an undo in the same run. Of the settle, alphaTab's `finish` is about half and the reset of derived fields the rest.

To make an edit of a long score cheaper, the settle and the comparison would both have to cover only the bars an edit can reach. That needs a rule for how far `finish` carries a change (a chain of ties can cross the whole song), and a gap in that rule would cost exactness. The whole-score comparison has no such rule: a field it does not know is compared like any other.

A key that changes the score in the tab editor costs one edit, one export of the whole score to alphaTex (the `onChange` text) and alphaTab's redraw of the track. All three grow with the length of the score, and the edit and the export with every track in it. Measured with two tracks of eighth notes (Bun, the same kind of desktop, median of 30 fret keys), edit + export: 4 bars 0.7 + 0.5 ms, 100 bars 10 + 3 ms, 300 bars 17 + 4 ms. The redraw is not in these figures; `bun run e2e:editor` measures it on a two-bar score only. The editor keeps the last 32 texts it wrote, to know one the app hands back, so that memory grows with the score's length too (about 62 KB a text at 300 bars).
