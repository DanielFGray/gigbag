import { describe, expect, it } from "bun:test"
import { exporter, importer, Settings } from "@coderline/alphatab"
import { importPasted } from "./lyrics.ts"
import { chartFromScore } from "./score-chart.ts"

/** The score as a player's upload gives it: alphaTex written as a Guitar Pro 7 file and read back. */
function upload(tex: string) {
  const reader = new importer.AlphaTexImporter()
  reader.initFromString(tex, new Settings())
  const bytes = new exporter.Gp7Exporter().export(reader.readScore(), new Settings())
  return importer.ScoreLoader.loadScoreFromBytes(bytes, new Settings())
}

describe("chartFromScore", () => {
  it("puts the author's chords from one track over the syllables of another, through a repeat", () => {
    const chart = chartFromScore(
      upload(`
        \\title "Round Trip"
        .
        \\track "Vocals"
        \\lyrics 2 "Hel-lo old friend how are you sing it loud now"
        \\lyrics 2 "Good-bye old friend fare thee well"
        \\section "Intro" r.1 | r.1 |
        \\section "Verse" \\ro 0.3.4 0.3.4 0.3.4 0.3.4 | \\rc 2 0.3.4 0.3.4 0.3.4 r.4 |
        \\section "Chorus" 0.3.4 0.3.4 0.3.4 0.3.4 |
        \\track "Guitar"
        \\chord "G" 3 3 0 0 2 3
        \\chord "C" 0 1 0 2 3 x
        \\chord "D" 2 3 2 0 x x
        \\chord "Em" 0 0 0 2 2 0
        3.6.2 {ch "G"} 3.6.2 | 3.5.2 {ch "C"} 3.5.2 |
        3.6.2 {ch "G"} 0.4.2 {ch "D"} | 3.5.1 {ch "C"} |
        0.6.2 {ch "Em"} 3.5.2 {ch "C"} |
      `),
    )
    expect(chart).toEqual({
      text: [
        "[Intro]",
        "| G     | C     |",
        "[Verse]",
        "G     D          C",
        "Hello old friend how are you",
        "[Verse]",
        "G       D          C",
        "Goodbye old friend fare thee well",
        "[Chorus]",
        "Em      C",
        "sing it loud now",
      ].join("\n"),
      key: "G",
      inferred: false,
      sung: true,
    })
  })

  const guitar = `
        \\track "Guitar"
        \\chord "A" 0 2 2 2 0 x
        \\chord "B" x 2 4 4 4 x
        \\chord "C" x 3 5 5 5 x
        \\chord "D" x 5 7 7 7 x
  `

  it("keeps an alternate ending with no repeat close, with its chords and stacked verse", () => {
    const chart = chartFromScore(
      upload(`
        .
        \\track "Vocals"
        0.3.2{lyrics 0 "one"} 0.3.2{lyrics 1 "two"} | 0.3.1{lyrics 0 "first"} |
        0.3.1{lyrics 1 "second"} | 0.3.1{lyrics 0 "end"} |
        ${guitar}
        3.6.1 {ch "A"} | \\ae 1 \\rc 2 3.6.1 {ch "B"} | \\ae 2 3.6.1 {ch "C"} | 3.6.1 {ch "D"} |
      `),
    )
    expect(chart).toEqual({
      text: ["A   B A       C      D", "one first two second end"].join("\n"),
      key: "A",
      inferred: false,
      sung: true,
    })
  })

  it("unrolls a third ending that has no repeat close, after two endings that repeat", () => {
    const chart = chartFromScore(
      upload(`
        .
        ${guitar}
        \\ro 3.6.1 {ch "A"} | \\ae 1 \\ae 2 \\rc 3 3.6.1 {ch "B"} |
        \\ae 3 3.6.1 {ch "C"} | 3.6.1 {ch "D"} |
      `),
    )
    expect(chart?.text).toBe("| A     | B     | A     | B     |\n| A     | C     | D     |")
  })

  it("follows Segno, Fine and D.S. al Fine as alphaTab plays them", () => {
    const chart = chartFromScore(
      upload(`
        .
        ${guitar}
        3.6.1 {ch "A"} | \\jump segno 3.6.1 {ch "B"} | \\jump fine 3.6.1 {ch "C"} |
        \\jump dalsegnoalfine 3.6.1 {ch "D"} |
      `),
    )
    expect(chart?.text).toBe("| A     | B     | C     | D     |\n| B     | C     |")
  })

  it("keeps the stacked verse through an unmarked continuation of an ending", () => {
    const chart = chartFromScore(
      upload(`
        .
        \\ro 0.3.2{lyrics 0 "one"} 0.3.2{lyrics 1 "two"} |
        \\ae 1 \\rc 2 0.3.1{lyrics 0 "first"} |
        \\ae 2 0.3.1{lyrics 1 "second"} | \\rc 2 0.3.1{lyrics 1 "more"} |
      `),
    )
    expect(chart?.text.split("\n").at(-1)).toBe("one first two second more")
  })

  it("sings the last verse when a jump returns into a repeat, however often its bars were heard", () => {
    const chart = chartFromScore(
      upload(`
        .
        \\ro \\jump segno 0.3.2{lyrics 0 "one"} 0.3.2{lyrics 1 "two"} |
        \\ae 1 \\rc 2 0.3.1{lyrics 0 "first"} |
        \\ae 2 \\jump fine 0.3.1{lyrics 1 "second"} |
        \\jump dalsegnoalfine 0.3.1{lyrics 0 "tail"} |
      `),
    )
    expect(chart?.text.split("\n").at(-1)).toBe("one first two second tail two second")
  })

  it("gives no syllable to a note tied over, as Guitar Pro does, so a chord lands on the held word", () => {
    const chart = chartFromScore(
      upload(`
        .
        \\track "Vocals"
        \\lyrics "one two three four"
        0.3.2 0.3.2 | -.3.2 0.3.4 0.3.4 |
        \\track "Guitar"
        \\chord "G" 3 3 0 0 2 3
        \\chord "C" 0 1 0 2 3 x
        3.6.1 {ch "G"} | 3.5.1 {ch "C"} |
      `),
    )
    expect(chart?.text).toBe("G   C\none two three four")
  })

  it("works out the chords from the notes when the author named none", () => {
    const chart = chartFromScore(
      upload(`
        .
        \\track "Vocals"
        \\lyrics "A-ma-zing grace how sweet the sound"
        r.4 0.3.4 0.3.4 0.3.4 | 0.3.2 0.3.2 | 0.3.2 0.3.2 | 0.3.1 |
        \\track "Guitar"
        (3.6 2.5 0.4 0.3 0.2 3.1).1 | (3.5 2.4 0.3 1.2 0.1).1 | (5.5 4.4 2.3 3.2 2.1).1 | (3.6 2.5 0.4 0.3 0.2 3.1).1 |
      `),
    )
    expect(chart).toEqual({
      text: ["G       C         D         G", "Amazing grace how sweet the sound"].join("\n"),
      key: "G",
      inferred: true,
      sung: true,
    })
  })

  it("spells worked-out chords in the key they suggest", () => {
    const chart = chartFromScore(
      upload(`
        .
        \\track "Guitar"
        (4.6 6.5 6.4).1 | (4.5 6.4 6.3).1 | (6.5 8.4 8.3).1 | (4.6 6.5 6.4).1 |
      `),
    )
    expect(chart?.key).toBe("Ab")
    expect(chart?.sung).toBe(false)
    expect(chart?.text).toBe("| Ab5   | Db5   | Eb5   | Ab5   |")
  })

  it("writes a worked-out chord on the beat where it changes", () => {
    const chart = chartFromScore(
      upload(`
        .
        \\track "Guitar"
        (3.6 2.5 0.4 0.3 0.2 3.1).4 (3.6 2.5 0.4 0.3 0.2 3.1).4 (3.6 2.5 0.4 0.3 0.2 3.1).4 (3.5 2.4 0.3 1.2 0.1).4 |
        (3.5 2.4 0.3 1.2 0.1).1 |
      `),
    )
    expect(chart?.text).toBe("| G / / C |       |")
  })

  it("holds a chord through repeats of it and power chords on its root, marking every bar", () => {
    const chart = chartFromScore(
      upload(`
        .
        \\track "Guitar"
        \\chord "G" 3 3 0 0 2 3
        \\chord "G5" x x x x 5 3
        \\chord "C" 0 1 0 2 3 x
        3.6.1 {ch "G"} | 3.6.1 {ch "G5"} | 3.6.1 {ch "G"} | 3.6.1 {ch "G"} | 3.6.1 {ch "G"} | r.1 | r.1 | r.1 | 3.5.1 {ch "C"} |
      `),
    )
    expect(chart?.text).toBe(
      ["| G     |       |       |       |", "|       |       |       |       |", "| C     |"].join("\n"),
    )
  })

  it("shows which beat each chord of a chord-only bar starts on", () => {
    const chart = chartFromScore(
      upload(`
        .
        \\track "Guitar"
        \\chord "G" 3 3 0 0 2 3
        \\chord "C" 0 1 0 2 3 x
        \\chord "D" 2 3 2 0 x x
        3.6.4 {ch "G"} 3.5.4 {ch "C"} 0.4.4 {ch "D"} 0.4.4 | 3.6.4 {ch "G"} 3.6.4 3.5.4 {ch "C"} 0.4.4 {ch "D"} |
      `),
    )
    expect(chart?.text).toBe("| G C D / | G / C D |")
  })

  it("writes a bar in beats when its only chord starts off the first beat", () => {
    const chart = chartFromScore(
      upload(`
        .
        \\track "Guitar"
        \\chord "G" 3 3 0 0 2 3
        \\chord "C" 0 1 0 2 3 x
        3.6.1 {ch "G"} | 3.6.2 {ch "G"} 3.5.2 {ch "C"} |
      `),
    )
    expect(chart?.text).toBe("| G     | / / C / |")
  })

  it("draws the bars held after a chord-only run's last chord, up to a section or a lyric line", () => {
    const guitar = `3.6.1 {ch "G"} | 3.5.1 {ch "C"} | 0.4.1 {ch "D"} | 0.4.1 | 0.4.1 | 0.4.1 |`
    const chart = (vocals: string) =>
      chartFromScore(
        upload(`
          .
          \\track "Vocals"
          \\lyrics "one two"
          ${vocals}
          \\track "Guitar"
          \\chord "G" 3 3 0 0 2 3
          \\chord "C" 0 1 0 2 3 x
          \\chord "D" 2 3 2 0 x x
          \\section "A" ${guitar} \\section "B" 3.6.1 {ch "G"} |
        `),
      )?.text
    const held = ["| G     | C     | D     |       |", "|       |       |"]
    expect(chart("r.1 | r.1 | r.1 | r.1 | r.1 | r.1 | 0.3.2 0.3.2 |")).toBe(
      ["[A]", ...held, "[B]", "G", "one two"].join("\n"),
    )
  })

  it("draws every full row of a chord held with no event between", () => {
    const chart = chartFromScore(
      upload(`
        .
        \\track "Guitar"
        (3.6 2.5 0.4 0.3 0.2 3.1).1 | r.1 | r.1 | r.1 | r.1 | r.1 | r.1 | r.1 | r.1 | (3.5 2.4 0.3 1.2 0.1).1 | (3.5 2.4 0.3 1.2 0.1).1 | (3.5 2.4 0.3 1.2 0.1).1 | (3.5 2.4 0.3 1.2 0.1).1 | (3.5 2.4 0.3 1.2 0.1).1 |
      `),
    )
    expect(chart?.text).toBe(
      [
        "| G     |       |       |       |",
        "|       |       |       |       |",
        "|       | C     |       |       |",
        "|       |       |",
      ].join("\n"),
    )
  })

  it("writes a worked-out change at mid-bar, and the first chord of a bar that starts with a rest at the bar line", () => {
    const chart = chartFromScore(
      upload(`
        .
        \\track "Guitar"
        (3.6 2.5 0.4 0.3 0.2 3.1).4 (3.6 2.5 0.4 0.3 0.2 3.1).4 (3.5 2.4 0.3 1.2 0.1).4 (3.5 2.4 0.3 1.2 0.1).4 | r.4 (5.5 4.4 2.3 3.2 2.1).4 (5.5 4.4 2.3 3.2 2.1).4 (5.5 4.4 2.3 3.2 2.1).4 |
      `),
    )
    expect(chart?.text).toBe("| G / C / | D     |")
  })

  it("cuts a 3/4 bar only at mid-bar", () => {
    const chart = chartFromScore(
      upload(`
        .
        \\track "Guitar"
        \\ts 3 4 (3.6 2.5 0.4 0.3 0.2 3.1).4 (3.6 2.5 0.4 0.3 0.2 3.1).4 (3.5 2.4 0.3 1.2 0.1).4 |
      `),
    )
    expect(chart?.text).toBe("| G C / |")
  })

  /** Sections A and B of one-bar chords; "-" is a bar with no chord name, and `vocals` a sung track. */
  function sections(a: string, b: string, vocals?: string): string | undefined {
    const bars = (names: string) =>
      names
        .split(" ")
        .map((name) => (name === "-" ? "r.1" : `3.6.1 {ch "${name}"}`))
        .join(" | ")
    return chartFromScore(
      upload(`
        .
        ${vocals === undefined ? "" : `\\track "Vocals" \\lyrics "one two" ${vocals}`}
        \\track "Guitar"
        \\chord "G" 3 3 0 0 2 3
        \\chord "C" 0 1 0 2 3 x
        \\section "A" ${bars(a)} | \\section "B" ${bars(b)} |
      `),
    )?.text
  }

  it("keeps a section named like a chord as a section in the stored chart", () => {
    expect(importPasted(sections("G", "C")!)).toBe(
      [
        "{start_of_verse: A}",
        "[|]  [G]      [|]",
        "{end_of_verse}",
        "{start_of_verse: B}",
        "[|]  [C]      [|]",
        "{end_of_verse}",
      ].join("\n"),
    )
  })

  it("leaves the chords after a section header to that section, restated", () => {
    expect(sections("C G", "G G C G")).toBe("[A]\n| C     | G     |\n[B]\n| G     |       | C     | G     |")
    expect(sections("G G", "G G")).toBe("[A]\n| G     |       |\n[B]\n| G     |       |")
    // B is sung from its first bar: its opening chord is over the words, though A ended on it.
    expect(sections("G G", "G C", "r.1 | r.1 | 0.3.2 0.3.2 |")).toBe("[A]\n| G     |       |\n[B]\nG   C\none two")
  })

  it("restates a chord held across a section header and draws the bars before the first one named", () => {
    expect(sections("C G", "- - C G")).toBe("[A]\n| C     | G     |\n[B]\n| G     |       | C     | G     |")
    expect(sections("C G", "- -")).toBe("[A]\n| C     | G     |\n[B]\n| G     |       |")
  })

  it("counts the bar of a repeated chord just before a sung line", () => {
    expect(sections("C", "G G G", "r.1 | r.1 | r.1 | 0.3.2 0.3.2 |")).toBe(
      "[A]\n| C     |\n[B]\n| G     |       |\none two",
    )
  })

  it("is null for a score with no chords and no lyrics", () => {
    expect(chartFromScore(upload(`. \\track "Guitar" r.1 | r.1 |`))).toBeNull()
  })

  it("writes the author's `7M` names so importPasted still reads the rows as chords", () => {
    const chart = chartFromScore(
      upload(`
        \\title "Majors"
        .
        \\track "Guitar"
        \\chord "F7M" 1 3 1 2 1 x
        \\chord "B7M" x 2 3 1 2 x
        \\section "Verse" r.1 {ch "F7M"} | r.1 {ch "B7M"} |
      `),
    )!
    expect(chart.text).toBe("[Verse]\n| F7M   | B7M   |")
    // The whole point of the form: the app stores the text through importPasted,
    // which must read the bar row as chords, not as lyric text.
    expect(importPasted(chart.text, chart.key)).toBe(
      "{key: F}\n{start_of_verse: Verse}\n[|]  [F7M]      [|]  [B7M]      [|]\n{end_of_verse}",
    )
  })
})
