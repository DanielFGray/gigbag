import { Duration, Effect, Queue, Schema, Scope, Stream } from "effect"
import { servedPath } from "../index.ts"
import { ACCENT_GAIN, BEAT_GAIN, CLICK_ONSET_SECONDS, clickWaveform } from "./click.ts"
import { type Click, type Clicks, playOrder } from "./clicks.ts"
import { EnvelopeBuilder } from "./envelope.ts"
import { Session, type SessionEvent, type SessionPlan } from "./session.ts"
import { CAPTURE_PROCESSOR_NAME, CAPTURE_WORKLET_PATH } from "./capture-worklet.ts"

/**
 * `clicks` is what the click plays: `steadyClicks` for one tempo until
 * stopped, or `scoreClicks` for a run of a score. A compound meter clicks its
 * dotted beats (6/8 as 2 beats, with `Subdivision` 3 to score eighths) or
 * every eighth (6/8 as 6 beats). `listen` opens the mic and times each note
 * against the click: the input whose `deviceId` is `micId`, or the browser's
 * default without one.
 */
export interface ClickOptions {
  readonly clicks: Clicks
  readonly listen: boolean
  readonly micId?: string
}

export type ClickEvent =
  | SessionEvent
  /**
   * The click is scheduled: `plan` places the count-in and the run's start on
   * the AudioContext's frame clock. A click at `seconds` sounds at frame
   * `plan.firstClick + Math.round(seconds * plan.sampleRate)`. Sent once,
   * before the first Beat.
   */
  | { readonly _tag: "Started"; readonly plan: SessionPlan }
  /**
   * With `listen`, each block of mic samples as the audio thread captured it,
   * `start` being the context frame of its first sample. Blocks are
   * contiguous; a gap is a Dropout. The samples are shared with the session:
   * read them, or copy them to keep them. A recorder writes the take's audio
   * from these on the click's own clock.
   */
  | { readonly _tag: "Captured"; readonly start: number; readonly samples: Float32Array }
  /** A click is sounding now. Beat 0 is the first click of the count-in. */
  | { readonly _tag: "Beat"; readonly beat: number }
  | { readonly _tag: "Failed"; readonly reason: string }
  /**
   * The microphone is open; `device` is the name the browser gives it.
   * `reportedLatencyMs` is the browser's own estimate of the speaker-to-mic
   * delay. Browsers estimate it differently, and it leaves out the sound's
   * travel through the air; use it only when the mic missed the click.
   */
  | { readonly _tag: "Listening"; readonly device: string; readonly reportedLatencyMs: number }
  /** The loudest sample (0 to 1) heard since the last Level event. */
  | { readonly _tag: "Level"; readonly peak: number }
  /**
   * The next 100 ms of the take's loudness envelope: ten levels (Envelope in
   * envelope.ts), starting at time 0, the first beat after the count-in as the
   * player heard it, with the speaker-to-mic latency removed.
   */
  | { readonly _tag: "Envelope"; readonly levels: string }

/**
 * Plays the clicks from the first beat of the count-in and emits each beat as
 * it sounds. With `listen`, it also opens the mic and emits what the session
 * hears, and runs until the stream is interrupted, also past the last click.
 * Without it, the stream ends once the last click has sounded. Interrupting the
 * stream stops the audio and closes the mic.
 */
export const clickTrack = ({ clicks, listen, micId }: ClickOptions): Stream.Stream<ClickEvent> =>
  Stream.callback<ClickEvent, AudioError>((queue) =>
    Effect.gen(function* () {
      const context = yield* Effect.acquireRelease(
        Effect.sync(() => new AudioContext({ latencyHint: "interactive" })),
        (context) => Effect.promise(() => context.close()),
      )
      yield* attempt("The browser would not start audio.", () => context.resume())
      const sampleRate = context.sampleRate
      const firstClick = Math.round((context.currentTime + START_DELAY_SECONDS) * sampleRate)
      const { countIn } = clicks
      const plan: SessionPlan = {
        sampleRate,
        firstClick,
        framesPerBeat: countIn.secondsPerBeat * sampleRate,
        countInBeats: countIn.beats,
        startFrame: firstClick + Math.round(clicks.startSeconds * sampleRate),
      }
      Queue.offerUnsafe(queue, { _tag: "Started", plan })
      if (listen) yield* hearMic(context, plan, micId, (event) => Queue.offerUnsafe(queue, event))

      const waveform = clickWaveform(sampleRate)
      const click = context.createBuffer(1, waveform.length, sampleRate)
      click.copyToChannel(waveform as Float32Array<ArrayBuffer>, 0)
      const timers = new Set<ReturnType<typeof setTimeout>>()
      // The context time at which the last click handed to the audio thread has left the speakers in full.
      let silentAt = 0
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          for (const timer of timers) clearTimeout(timer)
          timers.clear()
        }),
      )
      // Each click is handed to the audio thread once it is within the lookahead, which absorbs timer jitter.
      const schedule = (coming: Click, beat: number) =>
        Effect.gen(function* () {
          const at = (firstClick + Math.round(coming.seconds * sampleRate)) / sampleRate
          const wait = at - LOOKAHEAD_SECONDS - context.currentTime
          if (wait > 0) yield* Effect.sleep(Duration.seconds(wait))
          const gain = context.createGain()
          gain.gain.value = CLICK_VOLUME * (coming.accent ? ACCENT_GAIN : BEAT_GAIN)
          const source = context.createBufferSource()
          source.buffer = click
          source.connect(gain).connect(context.destination)
          // The waveform starts early, so that the click sounds at its scheduled time.
          source.start(at - CLICK_ONSET_SECONDS)
          silentAt = at - CLICK_ONSET_SECONDS + waveform.length / sampleRate + (context.outputLatency || 0)
          // The beat shows when the click leaves the speakers, not when it is scheduled.
          // Older Safari has no outputLatency; the beat then shows early by that delay.
          const delay = Math.max(0, (at - context.currentTime + (context.outputLatency || 0)) * 1000)
          const timer = setTimeout(() => {
            timers.delete(timer)
            Queue.offerUnsafe(queue, { _tag: "Beat", beat })
          }, delay)
          timers.add(timer)
        })
      // A click sounds on past its beat, and ending the stream closes the audio: wait for the rest of it.
      const endOnceSilent = Effect.gen(function* () {
        yield* Effect.sleep(Duration.seconds(Math.max(0, silentAt - context.currentTime)))
        Queue.endUnsafe(queue)
      })
      yield* Stream.fromIterable(playOrder(clicks)).pipe(
        Stream.zipWithIndex,
        Stream.runForEach(([coming, beat]) => schedule(coming, beat)),
        // With the mic open the run lasts until it is stopped: the player's last notes come after the last click.
        Effect.andThen(listen ? Effect.void : endOnceSilent),
        Effect.forkScoped,
      )
    }),
  ).pipe(Stream.catch((error): Stream.Stream<ClickEvent> => Stream.succeed({ _tag: "Failed", reason: error.message })))

/**
 * Opens the mic and feeds it to a session for `plan`, on the audio thread's
 * clock. Emits the device name, the mic level about ten times a second, the
 * take's loudness envelope, and every captured block and every session event.
 * The mic closes when the scope does.
 */
const hearMic = (
  context: AudioContext,
  plan: SessionPlan,
  micId: string | undefined,
  emit: (event: ClickEvent) => void,
): Effect.Effect<void, AudioError, Scope.Scope> =>
  Effect.gen(function* () {
    const mic = yield* Effect.acquireRelease(
      attempt("The page could not open the microphone.", async () => {
        // Browsers leave out mediaDevices on a page that is not secure (plain HTTP away from localhost).
        if (navigator.mediaDevices === undefined) throw new DOMException("no mediaDevices", "SecurityError")
        return navigator.mediaDevices.getUserMedia({
          audio: {
            ...(micId === undefined ? {} : { deviceId: { exact: micId } }),
            // The browser's echo cancelling would remove the click the session listens for.
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        })
      }),
      (mic) => Effect.sync(() => mic.getTracks().forEach((track) => track.stop())),
    )
    const track = mic.getAudioTracks()[0]
    // Older Safari has no outputLatency. Only some browsers give the input
    // latency, and the DOM types do not name it yet.
    const settings = track?.getSettings() ?? {}
    const inputSeconds = "latency" in settings && typeof settings.latency === "number" ? settings.latency : 0
    const reportedSeconds = (context.outputLatency || 0) + context.baseLatency + inputSeconds
    // The name shows the player which input the browser chose; an empty label means the default.
    emit({
      _tag: "Listening",
      device: track?.label || "the default microphone",
      reportedLatencyMs: reportedSeconds * 1000,
    })
    yield* attempt("The browser could not load the audio processor.", () =>
      context.audioWorklet.addModule(servedPath(CAPTURE_WORKLET_PATH)),
    )

    const session = new Session(plan)
    const envelope = new EnvelopeBuilder(plan.sampleRate, plan.startFrame)
    let pendingLevels = ""
    const emitEnvelope = () => {
      while (pendingLevels.length >= ENVELOPE_CHUNK_LEVELS) {
        emit({ _tag: "Envelope", levels: pendingLevels.slice(0, ENVELOPE_CHUNK_LEVELS) })
        pendingLevels = pendingLevels.slice(ENVELOPE_CHUNK_LEVELS)
      }
    }
    // The capture node outputs silence; its link to the destination keeps the browser running it.
    const capture = new AudioWorkletNode(context, CAPTURE_PROCESSOR_NAME, { numberOfInputs: 1, numberOfOutputs: 1 })
    let peak = 0
    let blocks = 0
    capture.port.onmessage = (event: MessageEvent<unknown>) => {
      if (!Schema.is(CaptureBlock)(event.data)) return
      emit({ _tag: "Captured", start: event.data.start, samples: event.data.samples })
      for (const sample of event.data.samples) peak = Math.max(peak, Math.abs(sample))
      if (++blocks === LEVEL_BLOCKS) {
        emit({ _tag: "Level", peak })
        peak = 0
        blocks = 0
      }
      pendingLevels += envelope.push(event.data.samples, event.data.start)
      try {
        for (const heard of session.hear(event.data.samples, event.data.start)) {
          if (heard._tag === "MeasuredLatency") pendingLevels += envelope.setLatency(heard.latencyMs)
          // Without a measured click, the browser's estimate is the only delay to remove.
          else if (heard._tag === "MissedClick") pendingLevels += envelope.setLatency(reportedSeconds * 1000)
          emit(heard)
        }
      } catch (cause) {
        // A fault in the analysis ends the take where the player can see it, not in silence.
        capture.port.onmessage = null
        emit({ _tag: "Failed", reason: `The analysis stopped: ${String(cause)}` })
      }
      emitEnvelope()
    }
    context.createMediaStreamSource(mic).connect(capture)
    capture.connect(context.destination)
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        capture.port.onmessage = null
        capture.disconnect()
      }),
    )
  })

class AudioError extends Schema.TaggedError<AudioError, { readonly brand: unique symbol }>()("AudioError", {
  message: Schema.String,
}) {}

/** Runs a browser call that returns a promise, and names what failed in words the player can act on. */
const attempt = <A>(failure: string, run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new AudioError({ message: describe(failure, cause) }),
  })

const describe = (failure: string, cause: unknown): string => {
  switch (errorName(cause)) {
    case "NotAllowedError":
      return "Microphone access was refused. Allow it in the browser's site settings, then start again."
    case "NotFoundError":
      return "The browser found no microphone."
    // The only constraint that can fail is the exact deviceId: the chosen mic is gone.
    case "OverconstrainedError":
      return "The chosen microphone is not connected. Choose another, then start again."
    case "SecurityError":
      return "The browser opens the microphone only on a secure page: HTTPS, or localhost."
  }
  return cause instanceof Error ? `${failure} ${cause.message}` : failure
}

/** A browser error's name. Firefox's OverconstrainedError is not a DOMException, so read `name` from any object. */
const errorName = (cause: unknown): string | undefined =>
  typeof cause === "object" && cause !== null && "name" in cause && typeof cause.name === "string"
    ? cause.name
    : undefined

const CaptureBlock = Schema.Struct({ start: Schema.Finite, samples: Schema.instanceOf(Float32Array) })

/** Time between pressing start and the first click, so the first click is never late. */
const START_DELAY_SECONDS = 0.3
/** Clicks are scheduled this far ahead, so a slow page never makes one late. */
const LOOKAHEAD_SECONDS = 0.15
const CLICK_VOLUME = 0.8
/** Mic blocks per Level event: 5 blocks of 1024 frames is about 10 a second. */
const LEVEL_BLOCKS = 5
/** Envelope levels per event: 100 ms, about ten events a second beside the level meter's ten, so the take re-renders about twenty times a second. */
const ENVELOPE_CHUNK_LEVELS = 10
