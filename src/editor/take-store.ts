/**
 * The take under review, kept in this browser's IndexedDB under a key the app
 * chooses, so that a reload does not lose it. This is the only place the kit
 * writes a take's audio; nothing here or in the review sends it anywhere.
 * Browser only.
 */
import { Effect, Option, Schema } from "effect"
import { TakeAdjustments, NO_ADJUSTMENTS } from "../charts/take-draft.ts"
import { PitchNote } from "../charts/pitch-notes.ts"
import { RecordedTake } from "../click/recording.ts"

const EditorTake = Schema.Struct({
  /** What `TakeRecorder.finish` gave. */
  recorded: RecordedTake,
  /** The track it was played for, as an index into the score's tracks. */
  track: Schema.Finite,
  /** The bars it was played over, from 0, both ends included. */
  bars: Schema.Struct({ first: Schema.Finite, last: Schema.Finite }),
})

export const ReviewState = Schema.Struct({
  adjustments: TakeAdjustments,
  selectedMs: Schema.NullOr(Schema.Finite),
  heard: Schema.NullOr(Schema.Array(PitchNote)),
})
export type ReviewState = typeof ReviewState.Type

const KeptTake = Schema.Struct({
  ...EditorTake.fields,
  /** Tells this take from any other kept under the same key, in this tab or another. */
  id: Schema.String,
  review: ReviewState,
})
export type KeptTake = typeof KeptTake.Type

/** A recorded take and the bars of the score it was played for. */
export type EditorTake = typeof EditorTake.Type

/** A take just recorded, with an id of its own and nothing heard or corrected yet. */
export const newTake = (take: EditorTake): KeptTake => ({
  ...take,
  id: crypto.randomUUID(),
  review: { adjustments: NO_ADJUSTMENTS, selectedMs: null, heard: null },
})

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
export const keepTake = (key: string, take: KeptTake) => transact("readwrite", (store) => store.put(take, key))

/** The take kept under `key`, if any. */
export const keptTake = Effect.fn("keptTake")(function* (key: string) {
  const held = yield* transact("readonly", (store) => store.get(key))
  if (held === undefined) return Option.none<KeptTake>()
  return Option.some(
    yield* Schema.decodeUnknownEffect(KeptTake)(held).pipe(Effect.mapError((cause) => new TakeStoreError({ cause }))),
  )
})

/**
 * Changes the record under `key` where it still holds the take `id`, in one transaction, as another tab may have
 * deleted that take or recorded over it. Gives whether it did.
 */
const changeKept = Effect.fnUntraced(function* (
  key: string,
  id: string,
  change: (cursor: IDBCursorWithValue, take: KeptTake) => void,
) {
  let changed = false
  yield* transact("readwrite", (store) => {
    const request = store.openCursor(key)
    request.onsuccess = () => {
      const cursor = request.result
      const take = Schema.decodeUnknownOption(KeptTake)(cursor?.value)
      if (cursor === null || Option.isNone(take) || take.value.id !== id) return
      change(cursor, take.value)
      changed = true
    }
    return request
  })
  return changed
})

/** Keeps a change to the review of the take `id`, and gives whether that take is still the one kept under `key`. */
export const keepReview = (key: string, id: string, change: Partial<ReviewState>) =>
  changeKept(key, id, (cursor, take) => cursor.update({ ...take, review: { ...take.review, ...change } }))

/** Removes the take `id` from under `key`; a take recorded over it stays. */
export const dropTake = (key: string, id: string) => changeKept(key, id, (cursor) => cursor.delete())
