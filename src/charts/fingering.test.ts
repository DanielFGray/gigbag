import { describe, expect, test } from "bun:test"
import { fingering, type Position } from "./fingering.ts"
import { writeFrets } from "./fretting.ts"

/** A shape as a chord chart writes it: a fret or x for each string, lowest first. */
const written = (shape: ReadonlyArray<Position>) =>
  writeFrets(Array.from({ length: 6 }, (_, i) => shape.find((p) => p.string === i)?.fret ?? null))

describe("fingering", () => {
  test("open chords and a barre chord are held as a chord chart draws them", () => {
    const e = [40, 47, 52, 56, 59, 64]
    const c = [48, 52, 55, 60, 64]
    const f = [41, 48, 53, 57, 60, 65]
    expect(fingering([e, c, f]).map(written)).toEqual(["0 2 2 1 0 0", "x 3 2 0 1 0", "1 3 3 2 1 1"])
  })

  test("a note after a phrase high on the neck is played there, not down at the nut", () => {
    // E5 and G5, then F4, whose lowest place is the high E string's first fret.
    const [, , last] = fingering([[76], [79], [65]])
    expect(last![0]!.fret).toBeGreaterThanOrEqual(9)
    expect(fingering([[65]])[0]).toEqual([{ string: 5, fret: 1 }])
  })

  test("a chord is held with four fingers, within four frets", () => {
    // Cmaj7 with a high G: the C on the B string's first fret would need a fifth finger.
    expect(fingering([[48, 52, 59, 60, 67]]).map(written)).toEqual(["x 3 2 5 0 3"])
    // E B A: the A on the D string is a six-fret stretch from the B, so it goes on the G string.
    expect(fingering([[40, 47, 57]]).map(written)).toEqual(["0 2 x 2 x x"])
  })

  test("two notes a fifth apart are played on neighbouring strings", () => {
    expect(fingering([[48, 55]]).map(written)).toEqual(["x 3 5 x x x"])
  })

  test("notes no hand position holds are spread over as few frets as possible", () => {
    // G2 and two Bs: the other way to hold all three spans frets 3 to 21.
    expect(fingering([[43, 59, 71]]).map(written)).toEqual(["3 x x x 0 7"])
  })

  test("a two-octave C scale starts in open position and climbs the top string", () => {
    const scale = [48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72]
    const played = fingering(scale.map((pitch) => [pitch])).map(([note]) => `${note!.string}:${note!.fret}`)
    expect(played.join(" ")).toBe("1:3 2:0 2:2 2:3 3:0 3:2 4:0 4:1 4:3 5:0 5:1 5:3 5:5 5:7 5:8")
  })

  test("an entry with no pitch does not move the notes around it", () => {
    const [a, b, c, d] = fingering([[63], [74], [65], [61]])
    expect(fingering([[], [63], [74], [], [65], [61], []])).toEqual([[], a!, b!, [], c!, d!, []])
  })

  test("pitches the neck cannot hold together are left out, lower ones kept", () => {
    // E2 and F2 are both only on the lowest string; D2 is below it.
    expect(fingering([[40, 41, 47], [38], []])).toEqual([
      [
        { string: 0, fret: 0 },
        { string: 1, fret: 2 },
      ],
      [],
      [],
    ])
  })
})
