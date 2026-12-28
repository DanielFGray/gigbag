import { Stream } from "effect";
import { type Clicks } from "./clicks.ts";
import { type PitchPoint } from "./pitch.ts";
import { type SessionEvent, type SessionPlan } from "./session.ts";
/**
 * `clicks` is what the click plays: `steadyClicks` for one tempo until
 * stopped, or `scoreClicks` for a run of a score. A compound meter clicks its
 * dotted beats (6/8 as 2 beats, with `Subdivision` 3 to score eighths) or
 * every eighth (6/8 as 6 beats). `listen` opens the mic and times each note
 * against the click: the input whose `deviceId` is `micId`, or the browser's
 * default without one.
 */
export interface ClickOptions {
    readonly clicks: Clicks;
    readonly listen: boolean;
    readonly micId?: string;
}
export type ClickEvent = SessionEvent
/**
 * The click is scheduled: `plan` places the count-in and the run's start on
 * the AudioContext's frame clock. A click at `seconds` sounds at frame
 * `plan.firstClick + Math.round(seconds * plan.sampleRate)`. Sent once,
 * before the first Beat.
 */
 | {
    readonly _tag: "Started";
    readonly plan: SessionPlan;
}
/**
 * With `listen`, each block of mic samples as the audio thread captured it,
 * `start` being the context frame of its first sample. Blocks are
 * contiguous; a gap is a Dropout. The samples are shared with the session:
 * read them, or copy them to keep them. A recorder writes the take's audio
 * from these on the click's own clock.
 */
 | {
    readonly _tag: "Captured";
    readonly start: number;
    readonly samples: Float32Array;
}
/**
 * A live single-note pitch estimate from the captured samples, for feedback
 * only (the pitch trace and the tuner). `atMs` is on the same clock as
 * `Note.atMs`, so it includes the speaker-to-mic latency. The grade never
 * reads this.
 */
 | {
    readonly _tag: "Pitch";
    readonly pitch: PitchPoint;
}
/** A click is sounding now. Beat 0 is the first click of the count-in. */
 | {
    readonly _tag: "Beat";
    readonly beat: number;
} | {
    readonly _tag: "Failed";
    readonly reason: string;
}
/**
 * The microphone is open; `device` is the name the browser gives it.
 * `reportedLatencyMs` is the browser's own estimate of the speaker-to-mic
 * delay. Browsers estimate it differently, and it leaves out the sound's
 * travel through the air; use it only when the mic missed the click.
 */
 | {
    readonly _tag: "Listening";
    readonly device: string;
    readonly reportedLatencyMs: number;
}
/** The loudest sample (0 to 1) heard since the last Level event. */
 | {
    readonly _tag: "Level";
    readonly peak: number;
};
/**
 * Plays the clicks from the first beat of the count-in and emits each beat as
 * it sounds. With `listen`, it also opens the mic and emits what the session
 * hears, and runs until the stream is interrupted, also past the last click.
 * Without it, the stream ends once the last click has sounded. Interrupting the
 * stream stops the audio and closes the mic.
 */
export declare const clickTrack: ({ clicks, listen, micId }: ClickOptions) => Stream.Stream<ClickEvent>;
