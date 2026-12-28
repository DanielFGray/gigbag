import { afterEach, expect, test } from "bun:test"
import { Effect } from "effect"
import { readTakeUpload, type TakeFile, uploadTake } from "./take-upload.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

// The server end is the module's own reader; only the network between the two is left out.
const serve = () => {
  const received: Array<TakeFile> = []
  globalThis.fetch = ((url: string, init: RequestInit) =>
    Effect.runPromise(
      readTakeUpload(new Request(new URL(url, "http://localhost"), init)).pipe(
        Effect.match({
          onSuccess: (files) => {
            received.push(...files)
            return new Response(null, { status: 201 })
          },
          onFailure: (error) => new Response(error.message, { status: 400 }),
        }),
      ),
    )) as typeof fetch
  return received
}

const audio = new Blob(["RIFF"], { type: "audio/wav" })

test("an uploaded take arrives as its audio, report and score, named after the take", async () => {
  const received = serve()
  const score = new File(["score"], "My Song.GP5")
  await Effect.runPromise(uploadTake("/takes", { name: "my-song-1", audio, report: { bars: 2 }, score }))
  expect(await Promise.all(received.map(async (file) => [file.name, await file.content.text()]))).toEqual([
    ["my-song-1.wav", "RIFF"],
    ["my-song-1.json", '{\n  "bars": 2\n}'],
    ["my-song-1.gp5", "score"],
  ])
})

test("a take whose name would leave its folder is refused, and the sender hears why", async () => {
  const received = serve()
  for (const name of ["../escape", "a/b", ".hidden"]) {
    const error = await Effect.runPromise(Effect.flip(uploadTake("/takes", { name, audio, report: {} })))
    expect(error.message).toBe("That is not a take.")
  }
  expect(received).toEqual([])
})

test("an audio type is stored under its whole subtype, or refused", async () => {
  const received = serve()
  const send = (name: string, type: string) =>
    uploadTake("/takes", { name, audio: new Blob(["RIFF"], { type }), report: {} })
  for (const [name, type] of [
    ["wave", "audio/x-wav"],
    ["mp4", "audio/x-m4a"],
    ["opus", "audio/webm;codecs=opus"],
  ] as const)
    await Effect.runPromise(send(name, type))
  expect(received.map((file) => file.name).filter((file) => !file.endsWith(".json"))).toEqual([
    "wave.wav",
    "mp4.m4a",
    "opus.webm",
  ])
  const error = await Effect.runPromise(Effect.flip(send("vendor", "audio/vnd.wave")))
  expect(error.message).toBe("That is not a take.")
})
