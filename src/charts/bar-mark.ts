/** True for a bar line or a beat slash, which a chord line holds among its chords and which name none. */
export function isBarMark(token: string): boolean {
  return /^(\|+|\/)$/.test(token)
}
