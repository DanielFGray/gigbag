import { describe, expect, test } from "bun:test"
import { nameChord } from "./chord-name.ts"

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** MIDI keys of notes written low to high, each above the one before: "C E G". */
function voiced(notes: string): ReadonlyArray<number> {
  let last = 47
  return notes.split(" ").map((note) => {
    const accidental = note[1] === "#" ? 1 : note[1] === "b" ? -1 : 0
    let key = 48 + SEMITONES[note[0]!]! + accidental
    while (key <= last) key += 12
    last = key
    return key
  })
}

const named = (cases: ReadonlyArray<readonly [string, string | null]>) => {
  for (const [notes, name] of cases) expect([notes, nameChord(voiced(notes))]).toEqual([notes, name])
}

describe("nameChord", () => {
  test("triads and power chords", () => {
    named([
      ["C E G", "C"],
      ["A C E", "Am"],
      ["B D F", "Bdim"],
      ["C E G#", "Caug"],
      ["E B E", "E5"],
    ])
  })

  test("6, 7, 9, 11 and 13 chords, also without the 5th players leave out", () => {
    named([
      ["C E G A", "C6"],
      ["D F A B", "Dm6"],
      ["C E G A D", "C6/9"],
      ["G B D F", "G7"],
      ["C E G B", "Cmaj7"],
      ["A C E G", "Am7"],
      ["B D F A", "Bm7b5"],
      ["B D F Ab", "Bdim7"],
      ["C Eb G B", "Cm(maj7)"],
      ["C E Bb", "C7"],
      ["C E G Bb D", "C9"],
      ["C E Bb D", "C9"],
      ["C E G B D", "Cmaj9"],
      ["A C E G B", "Am9"],
      ["C G Bb D F", "C11"],
      ["A C E G D", "Am11"],
      ["C E G Bb D A", "C13"],
      ["C E G B D A", "Cmaj13"],
      ["D F A C E B", "Dm13"],
    ])
  })

  test("sus and add chords", () => {
    named([
      ["D E A", "Dsus2"],
      ["D G A", "Dsus4"],
      ["E A B D", "E7sus4"],
      ["C E G D", "Cadd9"],
      ["A C E B", "Amadd9"],
      ["C E G F", "Cadd11"],
    ])
  })

  test("a bass that is not the root is written after a slash", () => {
    named([
      ["E G C", "C/E"],
      ["F# A D", "D/F#"],
      ["Ab C F", "Fm/Ab"],
      ["Bb C E G", "C7/Bb"],
      ["D C E G", "C/D"],
      ["G F A C", "F/G"],
      ["E A E A C", "Am/E"],
    ])
  })

  test("notes that two names fit take the simplest one, which the bass decides", () => {
    named([
      // C6 and Am7 are the same notes.
      ["C E G A", "C6"],
      ["A C E G", "Am7"],
      ["E A C G", "Am7/E"],
      ["G A C E", "Am7/G"],
      // Csus2 and Gsus4.
      ["C D G", "Csus2"],
      ["G C D", "Gsus4"],
      ["D G C", "Gsus4/D"],
      // Dm6 and Bm7b5.
      ["B D F A", "Bm7b5"],
      // Symmetric chords take the bass as their root.
      ["E G# C", "Eaug"],
      ["D F Ab B", "Ddim7"],
    ])
  })

  test("a tie goes to the root nearest above the bass", () => {
    named([
      // C6/9 without its 5th costs what Asus4/C does.
      ["C D E A", "C6/9"],
      // An augmented triad over E is as much F's as Db's or A's.
      ["E F A Db", "Faug/E"],
    ])
  })

  test("the notes may come in any order", () => {
    expect(nameChord([64, 62, 60])).toBe("Cadd9")
  })

  test("a bass outside the chord needs every tone of a chord of three notes above it", () => {
    named([
      // Over C, D E F is only part of Dmadd9, so C is the 7th of a Dm9.
      ["C D E F", "Dm9/C"],
      ["C Db D F", null],
      // D and A are two notes, not a D5 over C.
      ["C D A", null],
    ])
  })

  test("roots are spelled as charts write them", () => {
    named([
      ["Db F Ab", "Db"],
      ["C# E G#", "C#m"],
      ["Bb D F", "Bb"],
      ["G# B D#", "G#m"],
    ])
  })

  test("two notes, one note in octaves and a cluster have no name", () => {
    named([
      ["C E", null],
      ["A A A", null],
      ["C C# D", null],
    ])
  })
})
