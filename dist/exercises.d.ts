/**
 * Drum exercises written in music terms, and alphaTex to read them in alphaTab:
 * a stroke (sticking letter, optionally a named limb or kit piece, accent,
 * grace, diddle) on a subdivision fills the bars of an exercise; transforms
 * rotate, invert and displace accents; limb mapping plays the sticking between
 * a pair of limbs on kit voices. Failures are tagged errors, not throws.
 */
import { Effect, Schema } from "effect";
declare const StickingError_base: Schema.Class<StickingError, Schema.TaggedStruct<"StickingError", {
    readonly message: Schema.String;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
export declare class StickingError extends StickingError_base {
}
declare const RepeatError_base: Schema.Class<RepeatError, Schema.TaggedStruct<"RepeatError", {
    readonly message: Schema.String;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
export declare class RepeatError extends RepeatError_base {
}
declare const RotateError_base: Schema.Class<RotateError, Schema.TaggedStruct<"RotateError", {
    readonly message: Schema.String;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
export declare class RotateError extends RotateError_base {
}
declare const DisplaceError_base: Schema.Class<DisplaceError, Schema.TaggedStruct<"DisplaceError", {
    readonly message: Schema.String;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
export declare class DisplaceError extends DisplaceError_base {
}
declare const AlphaTexError_base: Schema.Class<AlphaTexError, Schema.TaggedStruct<"AlphaTexError", {
    readonly message: Schema.String;
    readonly cause: Schema.optional<Schema.Defect>;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
export declare class AlphaTexError extends AlphaTexError_base {
}
export declare const Hand: Schema.Literals<readonly ["R", "L"]>;
export type Hand = typeof Hand.Type;
export declare const Limb: Schema.Literals<readonly ["RH", "LH", "RF", "LF"]>;
export type Limb = typeof Limb.Type;
/**
 * The six pairs of limbs a sticking can be played between. The first limb plays
 * R, the second L. The keys are the inventory; the pair union and its value
 * list derive from it.
 */
declare const PAIR_LIMBS: {
    readonly "RH+LH": {
        readonly R: "RH";
        readonly L: "LH";
    };
    readonly "RF+LF": {
        readonly R: "RF";
        readonly L: "LF";
    };
    readonly "RH+RF": {
        readonly R: "RH";
        readonly L: "RF";
    };
    readonly "LH+LF": {
        readonly R: "LH";
        readonly L: "LF";
    };
    readonly "RH+LF": {
        readonly R: "RH";
        readonly L: "LF";
    };
    readonly "LH+RF": {
        readonly R: "LH";
        readonly L: "RF";
    };
};
export type LimbPair = keyof typeof PAIR_LIMBS;
export declare const LIMB_PAIRS: ReadonlyArray<LimbPair>;
export declare const LimbPair: Schema.Literals<readonly ("LH+LF" | "LH+RF" | "RF+LF" | "RH+LF" | "RH+LH" | "RH+RF")[]>;
export { VOICES } from "./drums.ts";
export declare const Voice: Schema.Literals<readonly ("closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare")[]>;
export type Voice = typeof Voice.Type;
/** The kit voice each limb plays: hands on the snare, right foot on the kick and left foot on the pedal hat. */
export declare const LimbVoices: Schema.Struct<{
    readonly RH: Schema.Literals<readonly ("closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare")[]>;
    readonly LH: Schema.Literals<readonly ("closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare")[]>;
    readonly RF: Schema.Literals<readonly ("closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare")[]>;
    readonly LF: Schema.Literals<readonly ("closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare")[]>;
}>;
export type LimbVoices = typeof LimbVoices.Type;
export declare const DEFAULT_LIMB_VOICES: LimbVoices;
export declare const Grace: Schema.Literals<readonly ["none", "flam", "drag"]>;
export type Grace = typeof Grace.Type;
/**
 * One slot of a pattern. `hand` is the sticking letter: it is what the lyrics
 * spell, what `invert` swaps, and the hand of the grace strokes. `piece` names
 * the limb or kit piece this stroke plays instead of its hand's mapped piece: a
 * limb plays that limb's voice, a voice plays that piece whatever the mapping
 * (unset plays the hand's mapped piece, so an unstroked pair stays one mapping).
 * `accent` plays the stroke loud, `grace` puts one or two grace strokes of the
 * opposite hand on the same piece before it, and `diddle` plays the slot as two
 * strokes of `hand` (the accent on the first).
 */
export declare const Stroke: Schema.Struct<{
    readonly hand: Schema.Literals<readonly ["R", "L"]>;
    readonly piece: Schema.optional<Schema.Union<readonly [Schema.Literals<readonly ["RH", "LH", "RF", "LF"]>, Schema.Literals<readonly ("closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare")[]>]>>;
    readonly accent: Schema.Boolean;
    readonly grace: Schema.Literals<readonly ["none", "flam", "drag"]>;
    readonly diddle: Schema.Boolean;
}>;
export type Stroke = typeof Stroke.Type;
export type StrokeOptions = {
    readonly accent?: boolean;
    readonly grace?: Grace;
    readonly diddle?: boolean;
    readonly piece?: Limb | Voice;
};
/** A plain stroke, or one with a named piece, accent, grace or diddle. */
export declare function stroke(hand: Hand, { accent, grace, diddle, piece }?: StrokeOptions): Stroke;
/**
 * The strokes a sticking string spells: `R` and `L` are plain strokes, `-` is a
 * rest, and whitespace is ignored. Fails with {@link StickingError} on any other
 * character.
 */
export declare const sticking: (text: string) => Effect.Effect<({
    readonly hand: "L" | "R";
    readonly piece?: "LF" | "LH" | "RF" | "RH" | "closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare" | undefined;
    readonly accent: boolean;
    readonly grace: "drag" | "flam" | "none";
    readonly diddle: boolean;
} | null)[], StickingError, never>;
/**
 * The subdivisions a pattern can sit on. The keys are the inventory; the
 * subdivision union and its value list derive from it. A plain subdivision's
 * `tuplet` is `undefined`; a triplet's is 3, alphaTex's `{tu n}` numerator with
 * alphaTab's default denominator.
 */
declare const SUBDIVISION_INFO: {
    quarters: {
        perQuarter: number;
        duration: number;
        tuplet: undefined;
    };
    eighths: {
        perQuarter: number;
        duration: number;
        tuplet: undefined;
    };
    sixteenths: {
        perQuarter: number;
        duration: number;
        tuplet: undefined;
    };
    "thirty-seconds": {
        perQuarter: number;
        duration: number;
        tuplet: undefined;
    };
    "eighth-triplets": {
        perQuarter: number;
        duration: number;
        tuplet: number;
    };
    "sixteenth-triplets": {
        perQuarter: number;
        duration: number;
        tuplet: number;
    };
};
export type Subdivision = keyof typeof SUBDIVISION_INFO;
export declare const SUBDIVISIONS: ReadonlyArray<Subdivision>;
export declare const Subdivision: Schema.Literals<readonly ("eighth-triplets" | "eighths" | "quarters" | "sixteenth-triplets" | "sixteenths" | "thirty-seconds")[]>;
/**
 * Strokes on a subdivision. Each entry is one slot, a stroke or null for a
 * rest. A pattern in an exercise fills one bar of its meter.
 */
export declare const Pattern: Schema.Struct<{
    readonly subdivision: Schema.Literals<readonly ("eighth-triplets" | "eighths" | "quarters" | "sixteenth-triplets" | "sixteenths" | "thirty-seconds")[]>;
    readonly strokes: Schema.$Array<Schema.NullOr<Schema.Struct<{
        readonly hand: Schema.Literals<readonly ["R", "L"]>;
        readonly piece: Schema.optional<Schema.Union<readonly [Schema.Literals<readonly ["RH", "LH", "RF", "LF"]>, Schema.Literals<readonly ("closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare")[]>]>>;
        readonly accent: Schema.Boolean;
        readonly grace: Schema.Literals<readonly ["none", "flam", "drag"]>;
        readonly diddle: Schema.Boolean;
    }>>>;
}>;
export type Pattern = typeof Pattern.Type;
/** A pattern of strokes on a subdivision. */
export declare function pattern(subdivision: Subdivision, strokes: ReadonlyArray<Stroke | null>): Pattern;
/**
 * The pattern's slots repeated end to end, `times` times. Fails with
 * {@link RepeatError} unless `times` is a whole number of at least one.
 */
export declare const repeat: (source: {
    readonly subdivision: "eighth-triplets" | "eighths" | "quarters" | "sixteenth-triplets" | "sixteenths" | "thirty-seconds";
    readonly strokes: readonly ({
        readonly hand: "L" | "R";
        readonly piece?: "LF" | "LH" | "RF" | "RH" | "closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare" | undefined;
        readonly accent: boolean;
        readonly grace: "drag" | "flam" | "none";
        readonly diddle: boolean;
    } | null)[];
}, times: number) => Effect.Effect<{
    subdivision: "eighth-triplets" | "eighths" | "quarters" | "sixteenth-triplets" | "sixteenths" | "thirty-seconds";
    strokes: ({
        readonly hand: "L" | "R";
        readonly piece?: "LF" | "LH" | "RF" | "RH" | "closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare" | undefined;
        readonly accent: boolean;
        readonly grace: "drag" | "flam" | "none";
        readonly diddle: boolean;
    } | null)[];
}, RepeatError, never>;
/**
 * Left-rotates the pattern's slots by `by`: the first `by` slots move to the
 * end, as Fig. 1 becomes Fig. 2 in the rudimental permutations. Negative `by`
 * rotates the other way. Fails with {@link RotateError} unless `by` is a whole
 * number of strokes.
 */
export declare const rotate: (source: {
    readonly subdivision: "eighth-triplets" | "eighths" | "quarters" | "sixteenth-triplets" | "sixteenths" | "thirty-seconds";
    readonly strokes: readonly ({
        readonly hand: "L" | "R";
        readonly piece?: "LF" | "LH" | "RF" | "RH" | "closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare" | undefined;
        readonly accent: boolean;
        readonly grace: "drag" | "flam" | "none";
        readonly diddle: boolean;
    } | null)[];
}, by: number) => Effect.Effect<{
    readonly subdivision: "eighth-triplets" | "eighths" | "quarters" | "sixteenth-triplets" | "sixteenths" | "thirty-seconds";
    readonly strokes: readonly ({
        readonly hand: "L" | "R";
        readonly piece?: "LF" | "LH" | "RF" | "RH" | "closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare" | undefined;
        readonly accent: boolean;
        readonly grace: "drag" | "flam" | "none";
        readonly diddle: boolean;
    } | null)[];
}, RotateError, never>;
/**
 * Swaps R and L on every stroke; rests stay rests and each stroke keeps its
 * ornaments. A stroke that names a limb inverts into the opposite limb, hands
 * with hands and feet with feet; a stroke that names a kit piece keeps it, and
 * only its sticking letter swaps.
 */
export declare function invert(source: Pattern): Pattern;
/**
 * Moves every accent forward `by` strokes among the pattern's strokes, wrapping
 * past the end. Rests are skipped and stay unaccented; positive `by` is later.
 * Fails with {@link DisplaceError} unless `by` is a whole number of strokes.
 */
export declare const displaceAccent: (source: {
    readonly subdivision: "eighth-triplets" | "eighths" | "quarters" | "sixteenth-triplets" | "sixteenths" | "thirty-seconds";
    readonly strokes: readonly ({
        readonly hand: "L" | "R";
        readonly piece?: "LF" | "LH" | "RF" | "RH" | "closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare" | undefined;
        readonly accent: boolean;
        readonly grace: "drag" | "flam" | "none";
        readonly diddle: boolean;
    } | null)[];
}, by: number) => Effect.Effect<{
    readonly subdivision: "eighth-triplets" | "eighths" | "quarters" | "sixteenth-triplets" | "sixteenths" | "thirty-seconds";
    readonly strokes: readonly ({
        readonly hand: "L" | "R";
        readonly piece?: "LF" | "LH" | "RF" | "RH" | "closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare" | undefined;
        readonly accent: boolean;
        readonly grace: "drag" | "flam" | "none";
        readonly diddle: boolean;
    } | null)[];
}, DisplaceError, never>;
export declare const Meter: Schema.Struct<{
    /** alphaTab's reader (the kit's `readPhrase`) takes numerators from 1 to 32. */
    readonly numerator: Schema.Int;
    /** alphaTab's reader takes only these denominators. */
    readonly denominator: Schema.Literals<readonly [1, 2, 4, 8, 16, 32, 64, 128]>;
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
        /** alphaTab's reader (the kit's `readPhrase`) takes numerators from 1 to 32. */
        readonly numerator: Schema.Int;
        /** alphaTab's reader takes only these denominators. */
        readonly denominator: Schema.Literals<readonly [1, 2, 4, 8, 16, 32, 64, 128]>;
    }>;
    readonly bars: Schema.$Array<Schema.Struct<{
        readonly subdivision: Schema.Literals<readonly ("eighth-triplets" | "eighths" | "quarters" | "sixteenth-triplets" | "sixteenths" | "thirty-seconds")[]>;
        readonly strokes: Schema.$Array<Schema.NullOr<Schema.Struct<{
            readonly hand: Schema.Literals<readonly ["R", "L"]>;
            readonly piece: Schema.optional<Schema.Union<readonly [Schema.Literals<readonly ["RH", "LH", "RF", "LF"]>, Schema.Literals<readonly ("closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare")[]>]>>;
            readonly accent: Schema.Boolean;
            readonly grace: Schema.Literals<readonly ["none", "flam", "drag"]>;
            readonly diddle: Schema.Boolean;
        }>>>;
    }>>;
    readonly limbs: Schema.Literals<readonly ("LH+LF" | "LH+RF" | "RF+LF" | "RH+LF" | "RH+LH" | "RH+RF")[]>;
    readonly voices: Schema.Struct<{
        readonly RH: Schema.Literals<readonly ("closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare")[]>;
        readonly LH: Schema.Literals<readonly ("closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare")[]>;
        readonly RF: Schema.Literals<readonly ("closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare")[]>;
        readonly LF: Schema.Literals<readonly ("closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare")[]>;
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
 * other kit voices (unlisted limbs keep the exercise's voices). A stroke that
 * names a limb follows the new voices for that limb; a stroke that names a kit
 * piece keeps it. Returns a new exercise.
 */
export declare function mapLimbs(source: Exercise, limbs: LimbPair, voices?: Partial<LimbVoices>): Exercise;
/**
 * The exercise as alphaTex: a percussion track with the sticking in `\lyrics`,
 * accents on the notes, grace beats before flams and drags, tuplets on their
 * beats and rests where the pattern rests.
 *
 * It first reads the exercise against the model, so a value built by hand
 * cannot carry a meter alphaTab rejects, and fails with {@link AlphaTexError}
 * when it does not fit. It then fails with {@link AlphaTexError} when an
 * exercise needs at least one bar, a bar does not fill its meter exactly, or
 * the meter cannot be filled evenly with a bar's subdivision.
 */
export declare const toAlphaTex: (source: {
    readonly title: string;
    readonly tempo: number;
    readonly meter: {
        readonly numerator: number;
        readonly denominator: 1 | 2 | 4 | 8 | 16 | 32 | 64 | 128;
    };
    readonly bars: readonly {
        readonly subdivision: "eighth-triplets" | "eighths" | "quarters" | "sixteenth-triplets" | "sixteenths" | "thirty-seconds";
        readonly strokes: readonly ({
            readonly hand: "L" | "R";
            readonly piece?: "LF" | "LH" | "RF" | "RH" | "closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare" | undefined;
            readonly accent: boolean;
            readonly grace: "drag" | "flam" | "none";
            readonly diddle: boolean;
        } | null)[];
    }[];
    readonly limbs: "LH+LF" | "LH+RF" | "RF+LF" | "RH+LF" | "RH+LH" | "RH+RF";
    readonly voices: {
        readonly RH: "closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare";
        readonly LH: "closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare";
        readonly RF: "closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare";
        readonly LF: "closedHiHat" | "crash" | "highTom" | "kick" | "lowTom" | "midTom" | "openHiHat" | "pedalHiHat" | "ride" | "snare";
    };
}) => Effect.Effect<string, AlphaTexError, never>;
