/**
 * The pieces of a drum kit, named once for everyone who plays them: the voice id
 * the exercise model uses, the name the editor shows on a row, and alphaTab's
 * alphaTex articulation name (alphaTab reads that name case-insensitively).
 */
export declare const VOICES: readonly ["crash", "ride", "closedHiHat", "openHiHat", "highTom", "midTom", "snare", "lowTom", "kick", "pedalHiHat"];
/** A kit piece as the exercise model names it. */
export type Voice = (typeof VOICES)[number];
/** Each voice's name on an editor row and alphaTex articulation name, top-down in staff order. */
export declare const KIT: Record<Voice, {
    readonly name: string;
    readonly tex: string;
}>;
