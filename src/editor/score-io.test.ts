import { describe, expect, test } from "bun:test"
import { openScore, saveScore } from "./score-io.ts"
import { EntrySession } from "./entry-session.ts"

const bytesOf = (text: string) => new TextEncoder().encode(text)

const GROOVE = String.raw`\track "Drums" \instrument percussion \articulation defaults kickhit.4 snarehit.4 r.2 |`
const RIFF = String.raw`\track "Guitar" \staff {tabs} \tuning e4 b3 g3 d3 a2 e2 3.3.4 5.3.4 r.2 |`

/** Each beat of the first bar as its frets, or the ids of its drum articulations. */
function firstBar(score: ReturnType<typeof openScore>["score"]) {
  const track = score.tracks[0]!
  return track.staves[0]!.bars[0]!.voices[0]!.beats.map((beat) =>
    beat.notes.map((note) =>
      note.isStringed ? note.fret : track.percussionArticulations[note.percussionArticulation]!.id,
    ),
  )
}

describe("opening and saving a score", () => {
  test("an edited alphaTex file is saved as alphaTex", () => {
    const opened = openScore("riff.alphatex", bytesOf(RIFF))
    const session = new EntrySession(opened.score)
    session.apply({ type: "select", bar: 0, beat: 2, row: 1 })
    session.apply({ type: "fret", fret: 12 })
    const saved = saveScore(opened.score, opened.format, "riff.alphatex")
    expect(saved.name).toBe("riff.alphatex")
    expect(firstBar(openScore(saved.name, saved.bytes).score)).toEqual([[3], [5], [12]])
  })

  // Crash cymbal is articulation 49 in Guitar Pro's and General MIDI's drum numbering.
  test("an edited Guitar Pro drum file is saved as Guitar Pro, with the piece that was added", () => {
    const written = saveScore(openScore("groove.tex", bytesOf(GROOVE)).score, "gp7", "groove.gp5")
    expect(written.name).toBe("groove.gp")
    const opened = openScore(written.name, written.bytes)
    expect(opened.format).toBe("gp7")
    const session = new EntrySession(opened.score)
    const crash = session.rows.findIndex((row) => row.name === "Crash") + 1
    session.apply({ type: "select", bar: 0, beat: 2, row: 1 })
    session.apply({ type: "hit", row: crash })
    const saved = saveScore(opened.score, opened.format, written.name)
    expect(firstBar(openScore(saved.name, saved.bytes).score)).toEqual([[35], [38], [49]])
  })

  // The fork adds `linear` to \tempo. Playback is the same without it, so only the saved flag shows the loss.
  test("a gradual tempo change is still gradual after saving as alphaTex", () => {
    const opened = openScore("ramp.alphatex", bytesOf(String.raw`\tempo 90 . 3.3.1 | \tempo (120 linear) 3.3.1`))
    const saved = saveScore(opened.score, opened.format, "ramp.alphatex")
    const tempos = openScore(saved.name, saved.bytes).score.masterBars.flatMap((bar) => bar.tempoAutomations)
    expect(tempos.map(({ value, isLinear }) => ({ value, isLinear }))).toEqual([
      { value: 90, isLinear: false },
      { value: 120, isLinear: true },
    ])
  })

  test("a file alphaTab cannot read is refused", () => {
    expect(() => openScore("notes.gp5", bytesOf("not a score"))).toThrow()
  })
})
