# Drum exercises

`src/exercises.ts` (`gigbag.js/exercises`) writes drum exercises as typed values
and turns them into alphaTex that alphaTab reads back. The values are Effect
Schema definitions, so the same names describe the TypeScript types and validate
data at a boundary.

## Model

- `Hand` is `R` or `L`; `Limb` is `RH`, `LH`, `RF`, or `LF`. `LIMB_PAIRS` holds
  the six pairs of limbs a sticking can be played between; the first limb plays
  R and the second plays L.
- `Voice` names the ten pieces in alphaTab's default percussion map. `LimbVoices`
  maps each limb to a voice, defaulting to hands on the snare, right foot on the
  kick, and left foot on the pedal hi-hat.
- `Stroke` is a sticking hand, an accent flag, a grace (`none`, `flam`, `drag`)
  and a diddle flag. `stroke()` fills the defaults. A flam is one grace stroke
  and a drag is two; a diddle plays the slot as two strokes of the same hand with
  the accent on the first.
- `sticking(text)` spells a sticking string: `R` and `L` are strokes, `-` is a
  rest, and whitespace is ignored.
- `Subdivision` names the slot value: quarters, eighths, sixteenths,
  thirty-seconds, eighth-triplets and sixteenth-triplets. `Pattern` is a
  subdivision and one slot per position, each a stroke or null for a rest.
  `repeat(pattern, times)` extends the slots end to end.
- `Meter` is a positive integer numerator and denominator; `Exercise` is a
  title, a positive tempo in quarter notes per minute, a meter, one pattern per
  bar, a `LimbPair`, and `LimbVoices`. `exercise()` fills in 4/4, `RH+LH`, and
  the default voices.

## Transforms

All transforms return new patterns or exercises and leave their input alone.

- `rotate(pattern, by)` moves the first `by` slots to the end (a left rotation);
  negative values rotate the other way. In the rudimental-permutation figures,
  `Fig. 1` rotated by one gives `Fig. 2`.
- `invert(pattern)` swaps R and L on every stroke; rests stay rests and each
  stroke keeps its ornaments.
- `displaceAccent(pattern, by)` moves every accent forward `by` strokes among
  the pattern's strokes, wrapping past the end. Rests are skipped and stay
  unaccented.
- `mapLimbs(exercise, limbs, voices?)` plays the same sticking with another limb
  pair. Voices given here override just those limbs; unlisted limbs keep the
  exercise's voice.

## alphaTex writer

`toAlphaTex(exercise)` writes one percussion track, named `Snare` when every
used voice is the snare and `Drums` otherwise. It has:

- `\title` with a quoted, escaped title, `\tempo` in quarter notes per minute,
  `\instrument percussion`, `\clef neutral`, and `\articulation defaults`.
- `\lyrics` with one R or L per sounding beat in order: grace beats, each diddle
  hit, and main strokes. Rests contribute no chunk; alphaTab skips rests in the
  same order.
- One bar per pattern, separated by `|`. Non-4/4 meters start the first bar with
  `\ts numerator denominator`; 4/4 uses alphaTab's default.
- Slots as alphaTab beat values from the subdivision table. A rest is `r`.
  Tuplet beats carry `{tu n}` using alphaTab's default denominator (`3` maps to
  3:2, `6` maps to 6:4). Sixteenth-triplets write `.16{tu 3}`, so they read as
  sixteenth triplets rather than sextuplets.
- A diddle splits one slot into two hits of half the slot value: the alphaTex
  duration doubles and a tuplet numerator doubles with it, keeping alphaTab's
  default denominator. The first hit carries the accent.
- An accent writes `{ac}` on the note (`SnareHit{ac}.16`). A flam writes one
  before-beat grace beat of the opposite hand, and a drag writes two, each with
  `{gr}` (`SnareHit.8{gr}`). alphaTab normalizes grace beat durations itself.

The writer validates the whole exercise before writing: an exercise needs at
least one bar, a bar must have exactly the slots its meter and subdivision need,
and the meter must divide evenly into those slots. Otherwise it throws an error
naming the bar and counts, instead of writing alphaTex alphaTab would reject.

## Where the next change goes

Each concern has one table, so a new value is added there and derived everywhere
else:

- A new kit voice edits `VOICES` and `VOICE_ARTICULATION`.
- A new subdivision edits `SUBDIVISIONS` and `SUBDIVISION_INFO` (slots per
  quarter, alphaTex duration, optional tuplet numerator).
- A new limb pairing edits `LIMB_PAIRS` and `PAIR_LIMBS`, and the schema types
  follow from the literals.

## Tests

`src/exercises.test.ts` generates the rudimental-permutations examples and
reads every written exercise back through alphaTab:

- the single paradiddle rotations as figures 1 to 8, each repeated twice to fill
  a 4/4 bar;
- the three displaced-accent scores (single strokes, double strokes, single
  paradiddles), with accents moved 0 to 3 sixteenths across four bars;
- all six limb pairings with default and distinct kit voices, plus all ten kit
  voices;
- ornaments, diddles, rests, tuplets, non-4/4 meters, escaped titles, pure
  transform behavior, and the writer's rejections.
