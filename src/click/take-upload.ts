/**
 * Sends a take's audio and its report from the browser to a server, and reads them there. One module holds both
 * ends, so the form's fields have one owner. Where the files are stored, and for how long, is the server's.
 */
import { Effect, Schema } from "effect"

export interface TakeUpload {
  /** The take's file name without an extension. */
  readonly name: string
  readonly audio: Blob
  /** Stored as JSON beside the audio. */
  readonly report: unknown
  /** The score played, when the server has no copy of its own. */
  readonly score?: File
}

export interface TakeFile {
  /** A plain file name: it has no directory part and does not start with a dot. */
  readonly name: string
  readonly content: Blob
}

export class TakeUploadError extends Schema.TaggedError<TakeUploadError, { readonly brand: unique symbol }>()(
  "TakeUploadError",
  { message: Schema.String },
) {}

/** POSTs the take to `url`. A refusal fails with the server's own words. */
export const uploadTake = Effect.fn("uploadTake")(function* (url: string, upload: TakeUpload) {
  const form = new FormData()
  form.set("name", upload.name)
  form.set("audio", upload.audio)
  // A file, not a text field: a form rewrites a text field's line ends.
  form.set("report", new Blob([JSON.stringify(upload.report, null, 2)], { type: "application/json" }))
  if (upload.score !== undefined) form.set("score", upload.score)
  const response = yield* Effect.tryPromise({
    try: (signal) => fetch(url, { method: "POST", body: form, signal }),
    catch: () => new TakeUploadError({ message: "The server could not be reached." }),
  })
  if (response.ok) return
  const said = yield* Effect.tryPromise({
    try: () => response.text(),
    catch: () => new TakeUploadError({ message: `The server answered ${response.status}.` }),
  })
  return yield* new TakeUploadError({ message: said || `The server answered ${response.status}.` })
})

/**
 * The files of an uploaded take: the audio, the report and the score when one was sent, all named after the take.
 * A form that is not a take, or a name that could leave the folder it is written to, fails.
 */
export const readTakeUpload = Effect.fn("readTakeUpload")(function* (request: Request) {
  const refused = () => new TakeUploadError({ message: "That is not a take." })
  const form = yield* Effect.tryPromise({ try: () => request.formData(), catch: refused })
  const { name, audio, report, score } = yield* Schema.decodeUnknownEffect(Form)(Object.fromEntries(form)).pipe(
    Effect.mapError(refused),
  )
  // "audio/wav" and "audio/x-wav" are stored as .wav, "audio/webm;codecs=opus" as .webm. Any other subtype with a
  // hyphen or a dot names no extension, and the take is refused.
  const kind = /^audio\/(?:x-)?([a-z0-9]+)(?:;|$)/.exec(audio.type)?.[1]
  if (kind === undefined) return yield* refused()
  const files: Array<TakeFile> = [
    { name: `${name}.${kind}`, content: audio },
    { name: `${name}.json`, content: report },
  ]
  if (score !== undefined) {
    const extension = /\.[a-z0-9]+$/i.exec(score.name)?.[0].toLowerCase()
    if (extension === undefined || extension === ".json") return yield* refused()
    files.push({ name: `${name}${extension}`, content: score })
  }
  return files
})

const Form = Schema.Struct({
  name: Schema.String.check(Schema.isPattern(/^(?!\.)[^/\\]{1,200}$/)),
  audio: Schema.instanceOf(Blob),
  report: Schema.instanceOf(Blob),
  score: Schema.optional(Schema.instanceOf(File)),
})
