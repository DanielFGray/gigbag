import { describe as group, expect, test } from "bun:test"
import { describe, lengthWords } from "./entry-words.ts"

group("the words the editor shows", () => {
  test("a bar's missing or extra length is named as a note value", () => {
    expect(lengthWords(960)).toBe("a quarter note")
    expect(lengthWords(480)).toBe("an eighth note")
    expect(lengthWords(1440)).toBe("a dotted quarter note")
    expect(lengthWords(320)).toBe("an eighth-note triplet")
    expect(lengthWords(2880)).toBe("a dotted half note")
    expect(lengthWords(4800)).toBe("5 quarter notes")
    expect(lengthWords(720 + 960)).toBe("7 sixteenth notes")
  })

  test("the status line says where the cursor is and what it is on", () => {
    expect(
      describe({
        bar: 1,
        beat: 2,
        beats: 4,
        row: 5,
        rowName: "A2",
        filled: new Set([5]),
        dynamics: 4,
        canPaste: false,
        duration: 8,
        dotted: true,
        triplet: false,
        rest: false,
        fret: 7,
        techniques: new Set(),
      }),
    ).toBe("Bar 2, beat 3 of 4 · string 5 (A2) · eighth, dotted · fret 7")
  })
})
