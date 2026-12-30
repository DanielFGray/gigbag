/**
 * Where a detected note starts, and the measures that placed it.
 *
 * All positions are context frames. The short windows start at `trainStart`,
 * one every `hop` frames; window w covers [trainStart + w·hop, + size).
 */
export interface Placement {
    /** The note start, or undefined when nothing in the search span rises above the sound before it. */
    readonly frame: number | undefined;
    /** The training sound is [trainStart, searchStart); the note starts in [searchStart, searchEnd). */
    readonly trainStart: number;
    readonly searchStart: number;
    readonly searchEnd: number;
    readonly size: number;
    readonly hop: number;
    /** Windows that lie wholly in the training sound. */
    readonly trainedWindows: number;
    /**
     * How far the prediction error rises in each short window over what came just
     * before it, in dB: the weighted mean over the instrument bins (NotePlacer)
     * of what each rises over its loudest, or 0 where it does not. 0 in the
     * training windows.
     */
    readonly error: Float64Array;
    /** The same rise of the samples themselves. */
    readonly sound: Float64Array;
}
/**
 * Places a note in a span of mic samples where a detector found it, from the
 * sound just before the span (the training sound).
 *
 * Two signals rise when a note starts. The samples themselves rise when the
 * note adds power, or strikes again after the old one has started to die away.
 * The prediction error of a linear predictor fitted to the training sound
 * (lpc.ts) rises when the note brings a spectrum the training sound did not
 * have, such as a legato bass note at the old note's level. This follows
 * Glover, Lazzarini & Timoney (EURASIP 2011), who detect onsets by
 * linear-prediction error.
 *
 * Each short window is compared, bin by bin, with the loudest of the windows
 * that ended in the REFERENCE_SECONDS before it began. That is long enough to
 * hold a period of a low note, whose ripple is then no rise, and short enough
 * to still see the dip before a note struck again. The dB rises are averaged
 * over the bins with the low ones weighted up, by one over the square root of
 * the frequency. Weighted alike, the many high bins, which mostly hold noise,
 * drown a note's partials; weighted by octave, the few low bins, where the
 * click leaks past its own, outweigh a quiet note. Each window takes the
 * larger rise of the two signals.
 *
 * The note's rise is the first window to reach half the largest, which finds
 * the first note of a strum, not the loudest. From there it is followed back
 * while it stays above FOOT of the largest rise, and at least MIN_RISE_DB: the
 * click leaks past its own bins, and a note sounding on it must not be timed by
 * that. The note starts where the last window that had not risen gives way to
 * the next. A step and a slow swell are both timed by their first departure
 * from the sound before, so the ripple of a swelling low note does not move it.
 */
export declare class NotePlacer {
    readonly size: number;
    readonly hop: number;
    /** Frames of training sound. */
    readonly trainFrames: number;
    private readonly spectrum;
    /** Each bin's share of the mean rise: one over the square root of its frequency, and 0 for the click's bins. */
    private readonly weights;
    /** The reference windows of window w are those from w - reach to w - size / hop. */
    private readonly reach;
    /** Bin power that counts as silence: SILENCE_DB under a full-scale sine, which reads (size / 4)² in its bin. */
    private readonly silence;
    /** `isClickBin` marks the click's bins in a spectrum of `size`, which the measures leave out. */
    constructor(sampleRate: number, size: number, hop: number, isClickBin: Uint8Array);
    /** Frames before `searchStart` that `place` reads. */
    get history(): number;
    /** Places the note that started in [searchStart, searchEnd). `read` must hold the frames from `searchStart - history`. */
    place(read: (frame: number) => number, searchStart: number, searchEnd: number): Placement;
    /** The rise of each window from `trained` on over its reference windows, as NotePlacer describes. */
    private rise;
}
