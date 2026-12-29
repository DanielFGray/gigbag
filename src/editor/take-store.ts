/**
 * The take under review, kept in this browser's IndexedDB under a key the app
 * chooses, so that a reload does not lose it. This is the only place the kit
 * writes a take's audio; nothing here or in the review sends it anywhere.
 * Browser only.
 */
import { Effect, Option, Schema } from "effect"

const Recorded = Schema.Struct({
  audio: Schema.instanceOf(Blob),
  sampleRate: Schema.Finite,
  audioStartFrame: Schema.Finite,
  click: Schema.Struct({
    countIn: Schema.Struct({
      beats: Schema.Finite,
      beatsPerBar: Schema.Finite,
      accents: Schema.Array(Schema.Finite),
      secondsPerBeat: Schema.Finite,
    }),
    startFrame: Schema.Finite,
    clickFrames: Schema.Array(Schema.Finite),
  }),
  latency: Schema.Struct({ measuredMs: Schema.NullOr(Schema.Finite), reportedMs: Schema.NullOr(Schema.Finite) }),
  device: Schema.NullOr(Schema.String),
  dropouts: Schema.Finite,
  notesMs: Schema.Array(Schema.Finite),
})

const EditorTake = Schema.Struct({
  /** What `TakeRecorder.finish` gave. */
  recorded: Recorded,
  /** The track it was played for, as an index into the score's tracks. */
  track: Schema.Finite,
  /** The bars it was played over, from 0, both ends included. */
  bars: Schema.Struct({ first: Schema.Finite, last: Schema.Finite }),
})

/** A recorded take and the bars of the score it was played for. */
export type EditorTake = typeof EditorTake.Type

/** Why the take could not be kept, read or removed. */
export class TakeStoreError extends Schema.TaggedError<TakeStoreError, { readonly brand: unique symbol }>()(
  "TakeStoreError",
  { cause: Schema.Defect() },
) {}

const DATABASE = "gigbag"
const STORE = "takes"

const openDatabase = Effect.callback<IDBDatabase, TakeStoreError>((resume) => {
  // A browser with storage turned off throws here instead of failing the request.
  try {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resume(Effect.succeed(request.result))
    request.onerror = () => resume(Effect.fail(new TakeStoreError({ cause: request.error })))
  } catch (cause) {
    resume(Effect.fail(new TakeStoreError({ cause })))
  }
})

/** One request in its own transaction; its result once the transaction has committed. */
const transact = <T>(mode: IDBTransactionMode, ask: (store: IDBObjectStore) => IDBRequest<T>) =>
  Effect.acquireUseRelease(
    openDatabase,
    (database) =>
      Effect.callback<T, TakeStoreError>((resume) => {
        try {
          const transaction = database.transaction(STORE, mode)
          const request = ask(transaction.objectStore(STORE))
          transaction.oncomplete = () => resume(Effect.succeed(request.result))
          transaction.onabort = () => resume(Effect.fail(new TakeStoreError({ cause: transaction.error })))
        } catch (cause) {
          resume(Effect.fail(new TakeStoreError({ cause })))
        }
      }),
    (database) => Effect.sync(() => database.close()),
  )

/** Keeps `take` under `key`, in place of any take kept there. */
export const keepTake = (key: string, take: EditorTake) => transact("readwrite", (store) => store.put(take, key))

/** The take kept under `key`, if any. */
export const keptTake = Effect.fn("keptTake")(function* (key: string) {
  const held = yield* transact("readonly", (store) => store.get(key))
  if (held === undefined) return Option.none<EditorTake>()
  return Option.some(
    yield* Schema.decodeUnknownEffect(EditorTake)(held).pipe(Effect.mapError((cause) => new TakeStoreError({ cause }))),
  )
})

/** Removes the take kept under `key`. */
export const dropTake = (key: string) => transact("readwrite", (store) => store.delete(key))
