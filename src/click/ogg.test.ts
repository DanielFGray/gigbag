import { expect, test } from "bun:test"
import { Effect } from "effect"
import { oggOpus } from "./ogg.ts"

test("an encoder whose packets stop before the take does fails with an error an app can handle", async () => {
  // An OpusHead with a pre-skip of 312 samples, and one 20 ms packet for a take 20 ms long: 312 samples short.
  const head = new Uint8Array(19)
  new DataView(head.buffer).setUint16(10, 312, true)
  const error = await Effect.runPromise(Effect.flip(oggOpus(head, [{ data: new Uint8Array(8), samples: 960 }], 960)))
  expect(error._tag).toBe("OpusError")
})
