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
