# Drum exercises

`src/exercises.ts` (`gigbag.js/exercises`) writes drum exercises as typed values
and turns them into alphaTex that alphaTab reads back. Decided with the user
2026-11-16: drums first, the model later becomes the "insert exercise" tools of
the Guitar Pro-style editor. The values are Effect Schema definitions, so the
same names describe the TypeScript types and validate data at a boundary; the
kit pieces they name live in one table, `src/drums.ts`, which the editor's
`src/editor/rows.ts` also reads.

## The model in music terms

A **stroke** is one hit: a sticking letter (`R` or `L`), optionally the limb or
kit piece it plays instead of its hand's mapped piece, an accent, a grace
(`flam` or `drag`) and a diddle. The sticking letter is what the score's lyrics
spell, what `invert` swaps, and which hand plays the grace strokes; the named
piece is what sounds. A flam is two strokes on one drum — the grace stroke
plays the piece its main stroke plays, with the opposite hand's letter.

A **pattern** puts strokes on a subdivision (quarters to thirty-seconds,
eighth- and sixteenth-triplets), one slot per position, null for a rest. An
**exercise** is a title and tempo, one meter, one pattern per bar, and how the
sticking maps onto limbs and kit voices: a limb pair (the first limb plays R,
the second L) and a voice per limb. The meter is restricted to what alphaTab's
alphaTex reader accepts — numerators 1 to 32, power-of-two denominators — so a
decoded exercise cannot describe a score alphaTab refuses.

Sticking is a separate fact from the limb mapping on purpose: the sticking
stays R/L-legible while the same pattern is replayed on another limb pair (or
re-voiced), and one owner per fact keeps the mapping in one place (`limbs` +
`voices`) instead of on every stroke.

## The transforms

`rotate` moves slots, `invert` swaps R and L (a stroke naming a limb inverts
into the opposite limb — hands with hands, feet with feet; a stroke naming a
kit piece keeps the piece and only its letter swaps), `displaceAccent` moves
the accent flags among the strokes, skipping rests, and `mapLimbs` re-voices
the exercise with another limb pair. All are pure; hand strokes and limb
strokes follow the exercise's mapping, so `mapLimbs` re-voices them, while
strokes that name a kit piece keep that piece.

## The alphaTex writer

`toAlphaTex` writes one percussion track (`Snare` when only the snare sounds,
`Drums` otherwise) with the sticking in `\lyrics`: one R or L per sounding
beat, in order — grace beats, each diddle hit, main strokes. Rests contribute
no lyric chunk because alphaTab skips rests in the same order, so a chunk on a
rest would shift every later sticking letter.

Tuplets stay 3:2 through a diddle: three in the time of two at any note value,
so halving a note inside a triplet only halves its note value and the group
around it stays a complete three. Writing a doubled tuplet numerator instead
mixes 6-groups with the neighbouring 3-groups, which alphaTab draws as a
different tuplet.

The writer reads its whole input against the `Exercise` schema first (house
rule: failures are typed tagged errors — `StickingError`, `RepeatError`,
`RotateError`, `DisplaceError`, `AlphaTexError`), then refuses to write when an
exercise has no bar, a bar does not fill its meter exactly, or the meter
cannot be filled evenly with a bar's subdivision. The bar-fills-meter rule
lives in the writer because it needs per-bar slot arithmetic and names the
failing bar; owning it in the schema too would run the same arithmetic twice.

## Where the next change goes

Each concern has one table, so a new value is added there and derived
everywhere else:

- A new kit piece adds one row to `src/drums.ts` (`VOICES`, the editor row
  name, the alphaTex articulation name); nothing else edits.
- A new subdivision edits `SUBDIVISIONS` and `SUBDIVISION_INFO` (slots per
  quarter, alphaTex duration, optional tuplet numerator).
- A new limb pairing edits `LIMB_PAIRS` and `PAIR_LIMBS`; the schema types
  follow from the literals.
