/**
 * Drum exercises written in music terms, and alphaTex to read them in alphaTab:
 * a stroke (sticking hand, accent, grace, diddle) on a subdivision fills the
 * bars of an exercise; pure transforms rotate, invert and displace accents;
 * limb mapping plays the sticking between a pair of limbs on kit voices.
 */
import { Schema } from "effect";
export declare const Hand: Schema.Literals<readonly ["R", "L"]>;
export type Hand = typeof Hand.Type;
export declare const Limb: Schema.Literals<readonly ["RH", "LH", "RF", "LF"]>;
export type Limb = typeof Limb.Type;
/** The six pairs of limbs a sticking can be played between. The first limb plays R, the second L. */
export declare const LIMB_PAIRS: readonly ["RH+LH", "RF+LF", "RH+RF", "LH+LF", "RH+LF", "LH+RF"];
export declare const LimbPair: Schema.Literals<readonly ["RH+LH", "RF+LF", "RH+RF", "LH+LF", "RH+LF", "LH+RF"]>;
export type LimbPair = typeof LimbPair.Type;
/** The kit pieces a stroke can play, named as alphaTab's default percussion map reads them. */
export declare const VOICES: readonly ["snare", "kick", "closedHiHat", "openHiHat", "pedalHiHat", "ride", "crash", "highTom", "midTom", "lowTom"];
export declare const Voice: Schema.Literals<readonly ["snare", "kick", "closedHiHat", "openHiHat", "pedalHiHat", "ride", "crash", "highTom", "midTom", "lowTom"]>;
export type Voice = typeof Voice.Type;
/** The kit voice each limb plays: hands on the snare, right foot on the kick and left foot on the pedal hat. */
export declare const LimbVoices: Schema.Struct<{
    readonly RH: Schema.Literals<readonly ["snare", "kick", "closedHiHat", "openHiHat", "pedalHiHat", "ride", "crash", "highTom", "midTom", "lowTom"]>;
    readonly LH: Schema.Literals<readonly ["snare", "kick", "closedHiHat", "openHiHat", "pedalHiHat", "ride", "crash", "highTom", "midTom", "lowTom"]>;
    readonly RF: Schema.Literals<readonly ["snare", "kick", "closedHiHat", "openHiHat", "pedalHiHat", "ride", "crash", "highTom", "midTom", "lowTom"]>;
    readonly LF: Schema.Literals<readonly ["snare", "kick", "closedHiHat", "openHiHat", "pedalHiHat", "ride", "crash", "highTom", "midTom", "lowTom"]>;
}>;
export type LimbVoices = typeof LimbVoices.Type;
export declare const DEFAULT_LIMB_VOICES: LimbVoices;
export declare const Grace: Schema.Literals<readonly ["none", "flam", "drag"]>;
export type Grace = typeof Grace.Type;
/**
 * One slot of a pattern. `hand` is the sticking letter of the main stroke,
 * `accent` plays it loud, `grace` puts one or two grace strokes of the opposite
 * hand before it, and `diddle` plays the slot as two strokes of `hand` (the
 * accent on the first). The limb and kit voice come from the exercise mapping.
 */
export declare const Stroke: Schema.Struct<{
    readonly hand: Schema.Literals<readonly ["R", "L"]>;
    readonly accent: Schema.Boolean;
    readonly grace: Schema.Literals<readonly ["none", "flam", "drag"]>;
    readonly diddle: Schema.Boolean;
}>;
export type Stroke = typeof Stroke.Type;
export type StrokeOptions = {
    readonly accent?: boolean;
    readonly grace?: Grace;
    readonly diddle?: boolean;
};
/** A plain stroke, or one with an accent, grace or diddle. */
export declare function stroke(hand: Hand, { accent, grace, diddle }?: StrokeOptions): Stroke;
/**
 * The strokes a sticking string spells: `R` and `L` are plain strokes, `-` is a
 * rest, and whitespace is ignored.
 */
export declare function sticking(text: string): ReadonlyArray<Stroke | null>;
export declare const SUBDIVISIONS: readonly ["quarters", "eighths", "sixteenths", "thirty-seconds", "eighth-triplets", "sixteenth-triplets"];
export declare const Subdivision: Schema.Literals<readonly ["quarters", "eighths", "sixteenths", "thirty-seconds", "eighth-triplets", "sixteenth-triplets"]>;
export type Subdivision = typeof Subdivision.Type;
/**
 * Strokes on a subdivision. Each entry is one slot, a stroke or null for a
 * rest. A pattern in an exercise fills one bar of its meter.
 */
export declare const Pattern: Schema.Struct<{
    readonly subdivision: Schema.Literals<readonly ["quarters", "eighths", "sixteenths", "thirty-seconds", "eighth-triplets", "sixteenth-triplets"]>;
    readonly strokes: Schema.$Array<Schema.NullOr<Schema.Struct<{
        readonly hand: Schema.Literals<readonly ["R", "L"]>;
        readonly accent: Schema.Boolean;
        readonly grace: Schema.Literals<readonly ["none", "flam", "drag"]>;
        readonly diddle: Schema.Boolean;
    }>>>;
}>;
export type Pattern = typeof Pattern.Type;
/** A pattern of strokes on a subdivision. */
export declare function pattern(subdivision: Subdivision, strokes: ReadonlyArray<Stroke | null>): Pattern;
/** The pattern's slots repeated end to end, `times` times. */
export declare function repeat(source: Pattern, times: number): Pattern;
/**
 * Left-rotates the pattern's slots by `by`: the first `by` slots move to the
 * end, as Fig. 1 becomes Fig. 2 in the rudimental permutations. Negative `by`
 * rotates the other way.
 */
export declare function rotate(source: Pattern, by: number): Pattern;
/** Swaps R and L on every stroke; rests stay rests and each stroke keeps its ornaments. */
export declare function invert(source: Pattern): Pattern;
/**
 * Moves every accent forward `by` strokes among the pattern's strokes, wrapping
 * past the end. Rests are skipped and stay unaccented; positive `by` is later.
 */
export declare function displaceAccent(source: Pattern, by: number): Pattern;
export declare const Meter: Schema.Struct<{
    readonly numerator: Schema.Int;
    readonly denominator: Schema.Int;
}>;
export type Meter = typeof Meter.Type;
/**
 * A drum exercise: a title and tempo, one meter, the pattern of each bar, and
 * how the R and L strokes are played on limbs and kit voices.
 */
export declare const Exercise: Schema.Struct<{
    readonly title: Schema.String;
    readonly tempo: Schema.Finite;
    readonly meter: Schema.Struct<{
        readonly numerator: Schema.Int;
        readonly denominator: Schema.Int;
    }>;
    readonly bars: Schema.$Array<Schema.Struct<{
        readonly subdivision: Schema.Literals<readonly ["quarters", "eighths", "sixteenths", "thirty-seconds", "eighth-triplets", "sixteenth-triplets"]>;
        readonly strokes: Schema.$Array<Schema.NullOr<Schema.Struct<{
            readonly hand: Schema.Literals<readonly ["R", "L"]>;
            readonly accent: Schema.Boolean;
            readonly grace: Schema.Literals<readonly ["none", "flam", "drag"]>;
            readonly diddle: Schema.Boolean;
        }>>>;
    }>>;
    readonly limbs: Schema.Literals<readonly ["RH+LH", "RF+LF", "RH+RF", "LH+LF", "RH+LF", "LH+RF"]>;
    readonly voices: Schema.Struct<{
        readonly RH: Schema.Literals<readonly ["snare", "kick", "closedHiHat", "openHiHat", "pedalHiHat", "ride", "crash", "highTom", "midTom", "lowTom"]>;
        readonly LH: Schema.Literals<readonly ["snare", "kick", "closedHiHat", "openHiHat", "pedalHiHat", "ride", "crash", "highTom", "midTom", "lowTom"]>;
        readonly RF: Schema.Literals<readonly ["snare", "kick", "closedHiHat", "openHiHat", "pedalHiHat", "ride", "crash", "highTom", "midTom", "lowTom"]>;
        readonly LF: Schema.Literals<readonly ["snare", "kick", "closedHiHat", "openHiHat", "pedalHiHat", "ride", "crash", "highTom", "midTom", "lowTom"]>;
    }>;
}>;
export type Exercise = typeof Exercise.Type;
export type ExerciseOptions = {
    readonly title: string;
    /** Quarter notes a minute. */
    readonly tempo: number;
    /** Defaults to 4/4. */
    readonly meter?: Meter;
    readonly bars: ReadonlyArray<Pattern>;
    /** Defaults to hands: RH+LH. */
    readonly limbs?: LimbPair;
    /** Kit voices by limb; unlisted limbs keep their defaults. */
    readonly voices?: Partial<LimbVoices>;
};
/** An exercise with defaults filled in: 4/4, the hands, and the default kit for each limb. */
export declare function exercise({ title, tempo, meter, bars, limbs, voices, }: ExerciseOptions): Exercise;
/**
 * Plays the exercise's R and L strokes with another limb pair and, when given,
 * other kit voices (unlisted limbs keep the exercise's voices). Returns a new
 * exercise.
 */
export declare function mapLimbs(source: Exercise, limbs: LimbPair, voices?: Partial<LimbVoices>): Exercise;
/**
 * The exercise as alphaTex: a percussion track with the sticking in `\lyrics`,
 * accents on the notes, grace beats before flams and drags, tuplets on their
 * beats and rests where the pattern rests. Throws when a bar does not fill its
 * meter.
 */
export declare function toAlphaTex(source: Exercise): string;
