# Attributions

This file lists every outside source gigbag.js (this kit) uses: code we adapted, data we fitted to, fonts we serve, research the code follows, and libraries whose license asks more than MIT does.

When a change brings in a source, add its entry in the same commit, with a link. The code comment that uses the source names it, so a reader can find the entry here.

## License condition for every consumer

ChordSheetJS is GPL-2.0-only. Its only non-test import is `src/charts/lyrics.ts`. These modules import `lyrics.ts`, directly or through another module, so they carry the condition too:

- `src/charts/lyrics.ts`
- `src/charts/doc.ts`
- `src/charts/marks.ts`
- `src/charts/scanned.ts`
- `src/charts/score-chart.ts`
- `src/charts/suggest.ts`

An app whose client bundle includes any of these modules takes on the GPL-2.0 condition for that bundle. The test files import ChordSheetJS too, but they are not shipped.

dfg.rocks and setlist both accept this condition.

## Data

- **ChordSheetJS chord table**: the scoring weights in `src/charts/voicing.ts` were fitted to its guitar shapes, and `src/charts/spelling.test.ts` checks that every one of its 902 chord names spells. GPL-2.0-only. <https://github.com/martijnversluis/ChordSheetJS>
- **Rock corpus (rs200)** by Trevor de Clercq and David Temperley, _A corpus analysis of rock harmony_. CC BY 4.0. `src/charts/rock-prior.json` holds the class unigram and bigram counts that `scripts/buildRockPrior.ts` builds from both analysts' readings of every song. `src/charts/suggest.ts` uses those counts as the fallback prior. `scripts/rockCorpus.ts`, `scripts/checkNumerals.ts` and `scripts/checkSuggestions.ts` read the corpus to check the code against it. The attribution is in the `source` field of `rock-prior.json`. <https://rockcorpus.midside.com>
- **Sonivox** (`dist/soundfont/sonivox.sf2` of `@coderline/alphatab`, Apache-2.0): the SoundFont the strummed guitar clip `test/fixtures/pitch/chords.wav` was rendered with.
- **GeneralUser GS** by S. Christian Collins: the SoundFont that `scripts/checkOnsets.ts` was run with to choose the click listener's detection constants, and that `scripts/makeSoundfontFixtures.ts` renders the guitar fixture clips in `test/fixtures/soundfont/` and the guitar and piano clips in `test/fixtures/pitch/` with (except `chords.wav`, which the script renders with the bundled Sonivox). The scripts take the SoundFont path; the SoundFont is not in this repository. Its license allows use for music, personal or commercial. <https://schristiancollins.com/generaluser.php>

## Fonts

- **Bravura** by Steinberg Media Technologies: the music font that alphaTab's dist folder holds as `font/Bravura.woff2`. `src/vite.ts` serves it under `/alphatab/font/`, `src/react.tsx` preloads it, `src/static.ts` names it in the `@font-face` of a standalone SVG, and `src/png.ts` draws PNG previews with `font/Bravura.otf`. SIL Open Font License 1.1. <https://github.com/steinbergmedia/bravura>. Glyph names follow SMuFL: <https://w3c.github.io/smufl/latest/>

## Libraries with conditions beyond MIT

- **alphaTab** (`@coderline/alphatab` 1.9.0-dfg.11): draws and plays scores and phrases. It is the release tarball of the fork at <https://github.com/DanielFGray/alphaTab>, which holds the kit's changes to alphaTab as source commits on 1.9.0. MPL-2.0. <https://alphatab.net>
- **resvg-js** (`@resvg/resvg-js` 2.6.2), the Node binding of resvg: draws a static score's SVG as a PNG (`src/png.ts`). MPL-2.0. <https://github.com/thx/resvg-js>, <https://github.com/linebender/resvg>
- **ChordSheetJS** (18.0.0): parses, transposes and formats stored ChordPro in `src/charts/lyrics.ts`. GPL-2.0-only. See the license condition above. <https://github.com/martijnversluis/ChordSheetJS>
- **diff-match-patch** (1.0.5): maps a player's marks through later chart revisions (`src/charts/follow.ts`). Apache-2.0. <https://github.com/JackuB/diff-match-patch>
- **basic-pitch** (`@spotify/basic-pitch` 1.0.1) and its model: transcribes a finished take's notes, chords and pitch contours in the browser worker (`src/charts/pitch-worker.ts`, bundled and served by `src/vite.ts`). Apache-2.0. <https://github.com/spotify/basic-pitch-ts>
- **TensorFlow.js** (`@tensorflow/tfjs` and `@tensorflow/tfjs-backend-wasm` 4.22.0): runs basic-pitch's model in its wasm backend (`src/charts/pitch-worker.ts`). Apache-2.0. <https://github.com/tensorflow/tfjs>

## Research

- **Bittner, R. M., Bosch, J. J., Rubinstein, D., Meseguer-Brocal, G. and Ewert, S.** (2022). "A Lightweight Instrument-Agnostic Model for Polyphonic Note Transcription and Multipitch Estimation." _Proc. IEEE ICASSP 2022_. basic-pitch, which the pitch worker runs (`src/charts/pitch-worker.ts`) and whose contour grid `src/charts/pitch-notes.ts` reads. <https://arxiv.org/abs/2203.09893>
- **de Cheveigné, A. and Kawahara, H.** (2002). "YIN, a fundamental frequency estimator for speech and music." _The Journal of the Acoustical Society of America_ 111(4), 1917–1930. The live pitch tracker (`src/click/pitch.ts`) uses its cumulative mean normalised difference function, thresholded first dip and parabolic interpolation. <https://doi.org/10.1121/1.1458024>
- **Krumhansl, C. L.** (1990). _Cognitive Foundations of Musical Pitch_. Oxford University Press. The key profiles and the correlation method in `guessKey` (`src/charts/lyrics.ts`). <https://global.oup.com/academic/product/cognitive-foundations-of-musical-pitch-9780195054663>
- **Sayegh, S. I.** (1989). "Fingering for String Instruments with the Optimum Path Paradigm." _Computer Music Journal_ 13(3), 76–84. Choosing string and fret for a whole run as the lowest-cost path, in `src/charts/fingering.ts`; the costs and their weights are ours. <https://doi.org/10.2307/3680014>
- **Viterbi, A. J.** (1967). "Error Bounds for Convolutional Codes and an Asymptotically Optimum Decoding Algorithm." _IEEE Transactions on Information Theory_ 13(2), 260–269. The least-cost path that `readTake` in `src/charts/take.ts` uses to choose the grids of a take's beats together. <https://doi.org/10.1109/TIT.1967.1054010>

The click's listener (`src/click/listener.ts`) follows four onset papers:

- **Böck, S. and Widmer, G.** (2013). "Maximum Filter Vibrato Suppression for Onset Detection." Proc. 16th DAFx, Maynooth, 55–61. SuperFlux: the detection stage's flux against a maximum-filtered earlier frame. <https://www.dafx.de/paper-archive/2013/papers/09.dafx2013_submission_12.pdf>. Reference implementation: <https://github.com/CPJKU/SuperFlux>
- **Glover, J., Lazzarini, V. and Timoney, J.** (2011). "Real-time detection of musical onsets with linear prediction and sinusoidal modeling." _EURASIP Journal on Advances in Signal Processing_ 2011:68. Linear-prediction error as the onset signal, used here to place each note. <https://doi.org/10.1186/1687-6180-2011-68>
- **Böck, S., Krebs, F. and Schedl, M.** (2012). "Evaluating the Online Capabilities of Onset Detection Methods." Proc. 13th ISMIR, Porto, 49–54. The peak picking of the detection stage: the largest flux in a short window, over a moving average. <https://archives.ismir.net/ismir2012/paper/000049.pdf>
- **Bello, J. P., Daudet, L., Abdallah, S., Duxbury, C., Davies, M. and Sandler, M. B.** (2005). "A Tutorial on Onset Detection in Music Signals." _IEEE Transactions on Speech and Audio Processing_ 13(5), 1035–1047. The detection threshold follows the median of the recent flux. <https://doi.org/10.1109/TSA.2005.851998>

Read while planning key detection from chord symbols; no code follows these yet:

- **Noland, K. and Sandler, M.** (2006). "Key Estimation Using a Hidden Markov Model." ISMIR 2006. A 24-state HMM over chord transitions; 91% correct on 110 Beatles songs. <https://archives.ismir.net/ismir2006/paper/000091.pdf>
- **Lee, K.** (2007). "A Unified System for Chord Transcription and Key Extraction Using Hidden Markov Models." ISMIR 2007. One HMM per key. <https://archives.ismir.net/ismir2007/paper/000245.pdf>
- **Temperley, D. and de Clercq, T.** (2013). "Statistical Analysis of Harmony and Melody in Rock Music." _Journal of New Music Research_ 42(3): 187–204. Key finding from chord roots and metrical position. <https://doi.org/10.1080/09298215.2013.788039>. Author copy: <https://www.midside.com/publications/temperley_declercq_2013.pdf>
- **Bunks, C. and Weyde, T.** (2022). "Jazz Contrafact Detection." arXiv:2208.00792. Picks the key signature whose diatonic chords hold the most beats. <https://arxiv.org/abs/2208.00792>

## Test material

- **"Amazing Grace"**: words by John Newton (1779), in the public domain. `test/fixtures/amazing-grace.txt` holds the text. `test/fixtures/make-scans.ts` typesets it into the PDF, PNG, word-box and Tesseract fixtures beside it (`amazing-grace.pdf`, `amazing-grace.png`, `amazing-grace.bbox.xhtml`, `amazing-grace.tsv`).
