import type { BarLength, EntryAction, EntryPosition, NoteValue } from "./entry-session.ts";
export declare const VALUE_NAMES: Record<NoteValue, string>;
export declare const VALUE_LABELS: Record<NoteValue, string>;
/** The status line: where the cursor is and what it is on. */
export declare function describe(position: EntryPosition, drums?: boolean): string;
/** A bar whose beats do not add up, as a sentence. */
export declare function barWarning({ bar, ticks, expected }: BarLength): string;
/** Why a technique did not hold, when it changed nothing. */
export declare function hintFor(position: EntryPosition, action: EntryAction): string | null;
/** A length in ticks as words: "a quarter note", "2 eighth notes". */
export declare function lengthWords(ticks: number): string;
