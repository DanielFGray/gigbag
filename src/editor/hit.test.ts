import { describe, expect, test } from "bun:test"
import { rendering, Settings } from "@coderline/alphatab"
import { scoreOf } from "../../test/score.ts"
import { hitScore } from "./hit.ts"

/**
 * Draws the first track with alphaTab's own renderer, scaled, so a lookup that forgot the scale
 * misses. Note head bounds are on: they say where alphaTab painted each note, apart from the lines.
 */
function draw(tex: string) {
  const score = scoreOf(tex)
  const settings = new Settings()
  settings.core.engine = "svg"
  settings.core.useWorkers = false
  settings.core.enableLazyLoading = false
  settings.core.includeNoteBounds = true
  settings.display.scale = 1.25
  const renderer = new rendering.ScoreRenderer(settings)
  renderer.width = 1200
  renderer.renderScore(score, [0])
  return { score, lookup: renderer.boundsLookup! }
}

/** Every painted note head: its note, the notation it was painted in, and its center. */
function heads(lookup: rendering.BoundsLookup) {
  return lookup.staffSystems.flatMap((system) =>
    system.bars.flatMap((master) =>
      master.bars.flatMap((bar) =>
        bar.beats.flatMap((beat) =>
          (beat.notes ?? []).map(({ note, noteHeadBounds: { x, y, w, h } }) => ({
            note,
            beat,
            notation: bar.staffLines.notation,
            x: x + w / 2,
            y: y + h / 2,
          })),
        ),
      ),
    ),
  )
}

/** The drawn bar of one bar of the score, in one notation. */
function barOf(lookup: rendering.BoundsLookup, index: number, notation: string) {
  return lookup.findMasterBarByIndex(index)!.bars.find((bar) => bar.staffLines.notation === notation)!
}

const stringY = (bar: rendering.BarBounds, string: number) =>
  bar.staffLines.firstLineY + (bar.staffLines.lineCount - string) * bar.staffLines.lineSpacing

describe("hitScore", () => {
  test("a tap on a painted fret number is its beat and string, on the tab and not the staff above", () => {
    const { lookup } = draw(`\\staff {score tabs} . 0.6.4 (2.5 3.1).4 5.3.4 7.2.4 | 8.4.2 1.1.2`)
    const painted = heads(lookup)
    const frets = painted.filter((head) => head.notation === "tab")
    expect(frets.length).toBe(7)
    for (const { note, beat, x, y } of frets) {
      const hit = hitScore(lookup, x, y)
      expect(hit?.position).toEqual({ _tag: "String", string: note.string })
      expect(hit?.beat?.beat).toBe(beat.beat)
      expect(hit?.bar.staffLines.notation).toBe("tab")
    }
    for (const { beat, x, y } of painted.filter((head) => head.notation === "score")) {
      const hit = hitScore(lookup, x, y)
      expect(hit?.bar.staffLines.notation).toBe("score")
      expect(hit?.position._tag).toBe("Step")
      expect(hit?.beat?.beat).toBe(beat.beat)
    }
  })

  test("an empty string and a rest are positions like any other", () => {
    const { score, lookup } = draw(`\\staff {tabs} . 3.6.4 r.4 3.6.2`)
    const bar = barOf(lookup, 0, "tab")
    const [note, rest] = score.tracks[0]!.staves[0]!.bars[0]!.voices[0]!.beats
    for (const beat of [note!, rest!]) {
      const { onNotesX } = lookup.findBeat(beat)!
      for (let string = 1; string <= 6; string++) {
        const hit = hitScore(lookup, onNotesX + 2, stringY(bar, string) + 1)
        expect(hit?.position).toEqual({ _tag: "String", string })
        expect(hit?.beat?.beat).toBe(beat)
        expect(hit?.y).toBeCloseTo(stringY(bar, string))
      }
    }
    // A finger a little past the outer string still means that string.
    const above = hitScore(lookup, lookup.findBeat(note!)!.onNotesX, stringY(bar, 6) - bar.staffLines.lineSpacing)
    expect(above?.position).toEqual({ _tag: "String", string: 6 })
  })

  test("a tap between two notes gives the place a new beat takes, before the first and after the last too", () => {
    const { lookup } = draw(`\\staff {tabs} . 1.6.4 2.6.4 3.6.4 4.6.4`)
    const bar = barOf(lookup, 0, "tab")
    const columns = bar.beats.map((beat) => beat.onNotesX)
    const y = stringY(bar, 3)
    const places = [columns[0]! - 3, ...columns.map((column) => column + 3)].map((x) => hitScore(lookup, x, y)!)
    expect(places.map((place) => place.insertAt)).toEqual([0, 1, 2, 3, 4])
    // Each cursor stands between the notes it separates.
    places.forEach((place, i) => {
      expect(place.cursorX).toBeGreaterThan(columns[i - 1] ?? bar.realBounds.x - 1)
      expect(place.cursorX).toBeLessThanOrEqual(columns[i] ?? bar.realBounds.x + bar.realBounds.w)
    })
  })

  test("a tap on a drum hit is the step its articulation is written on", () => {
    const { score, lookup } = draw(`
      \\track "Drums" \\instrument percussion \\articulation defaults
      . (kickhit hihatclosed).4 snarehit.4 crashhighhit.4 hightomhit.4
    `)
    const painted = heads(lookup)
    expect(painted.length).toBe(5)
    for (const { note, x, y } of painted) {
      const articulation = score.tracks[0]!.percussionArticulations[note.percussionArticulation]!
      expect(hitScore(lookup, x, y)?.position).toEqual({ _tag: "Step", step: articulation.staffLine })
    }
  })

  test("the voice asked for picks the beat, and a voice with none leaves it empty", () => {
    const { score, lookup } = draw(`\\staff {tabs} \\voice 1.1.2 2.1.2 \\voice 3.6.1`)
    const bar = barOf(lookup, 0, "tab")
    const voices = score.tracks[0]!.staves[0]!.bars[0]!.voices
    const x = lookup.findBeat(voices[0]!.beats[1]!)!.onNotesX + 2
    const y = stringY(bar, 4)
    expect(hitScore(lookup, x, y)?.beat?.beat).toBe(voices[0]!.beats[1]!)
    expect(hitScore(lookup, x, y, 1)?.beat?.beat).toBe(voices[1]!.beats[0]!)
    expect(hitScore(lookup, x, y, 3)).toMatchObject({ beat: null, insertAt: 0 })
  })

  test("the bar under the point is the one hit, and outside the music there is none", () => {
    const { lookup } = draw(`\\staff {tabs} . ${Array.from({ length: 12 }, () => "0.6.1").join(" | ")}`)
    expect(lookup.staffSystems.length).toBeGreaterThan(1)
    for (let index = 0; index < 12; index++) {
      const bar = barOf(lookup, index, "tab")
      const hit = hitScore(lookup, bar.realBounds.x + bar.realBounds.w / 2, stringY(bar, 3))
      expect(hit?.bar.bar.index).toBe(index)
    }
    const { realBounds } = lookup.staffSystems.at(-1)!
    expect(hitScore(lookup, realBounds.x + 10, realBounds.y + realBounds.h + 50)).toBeNull()
    expect(hitScore(lookup, realBounds.x + realBounds.w + 50, realBounds.y + 5)).toBeNull()
  })
})
