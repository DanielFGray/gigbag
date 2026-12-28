/**
 * An Ogg Opus file (RFC 7845, on the Ogg of RFC 3533) from encoded Opus packets: the container a take is saved
 * in. It states where the sound starts and ends to the sample, so a decoder gives back exactly the samples that
 * went in, without the encoder's lead-in or the padding of its last frame.
 */
import { Effect, Schema } from "effect"

/** Why a take has no Opus file, in words for the player. */
export class OpusError extends Schema.TaggedError<OpusError, { readonly brand: unique symbol }>()("OpusError", {
  message: Schema.String,
}) {}

export interface OpusPacket {
  readonly data: Uint8Array
  /** How long the packet plays, in samples at 48 kHz, Ogg Opus's clock. */
  readonly samples: number
}

/**
 * `head` is the encoder's OpusHead, which says how many samples of lead-in (its pre-skip) a decoder drops.
 * `length` is how many samples at 48 kHz play after them; the packets must hold at least the two together, and
 * those after that point are left out. Fails when they hold less.
 */
export const oggOpus = Effect.fn("oggOpus")(function* (
  head: Uint8Array,
  packets: ReadonlyArray<OpusPacket>,
  length: number,
) {
  const preSkip = new DataView(head.buffer, head.byteOffset, head.byteLength).getUint16(10, true)
  // The two headers sit on pages of their own, at position 0.
  const pages = [page([head], 0, 0, FIRST_PAGE), page([tags()], 0, 1, 0)]
  let held: Array<Uint8Array> = []
  let position = 0
  let segments = 0
  // Only the last page may be cut short, so it must hold the packet the sound ends in: no packet follows that one.
  const needed: Array<OpusPacket> = []
  for (let samples = 0, i = 0; samples < preSkip + length; i++) {
    const packet = packets[i]
    if (packet === undefined)
      return yield* new OpusError({ message: "This browser's Opus encoder left off the end of the take." })
    needed.push(packet)
    samples += packet.samples
  }
  needed.forEach((packet, i) => {
    held.push(packet.data)
    position += packet.samples
    segments += segmentsOf(packet.data)
    const next = needed[i + 1]
    if (next !== undefined && segments + segmentsOf(next.data) <= MAX_SEGMENTS && held.length < PACKETS_PER_PAGE) return
    // The last page's position falls short of its packets' total: the decoder cuts the rest off the end.
    pages.push(
      next === undefined
        ? page(held, preSkip + length, pages.length, LAST_PAGE)
        : page(held, position, pages.length, 0),
    )
    held = []
    segments = 0
  })
  return new Blob(pages, { type: "audio/ogg;codecs=opus" })
})

const FIRST_PAGE = 2
const LAST_PAGE = 4
/** A page lists at most this many lengths of up to 255 bytes. */
const MAX_SEGMENTS = 255
/** One second of 20 ms packets, so a player can seek by pages. */
const PACKETS_PER_PAGE = 50
/** A take is one stream in its own file, so any serial number will do. */
const SERIAL = 1

const segmentsOf = (packet: Uint8Array): number => Math.floor(packet.length / 255) + 1

/** The comment header: the writer's name and no comments. */
const tags = (): Uint8Array => {
  const vendor = new TextEncoder().encode("gigbag.js")
  const out = new Uint8Array(8 + 4 + vendor.length + 4)
  out.set(new TextEncoder().encode("OpusTags"))
  new DataView(out.buffer).setUint32(8, vendor.length, true)
  out.set(vendor, 12)
  return out
}

const page = (
  packets: ReadonlyArray<Uint8Array>,
  position: number,
  sequence: number,
  flags: number,
): Uint8Array<ArrayBuffer> => {
  // Each packet is listed as its full 255s, then what is left, which may be 0.
  const lengths = packets.flatMap((packet) => [...Array<number>(segmentsOf(packet) - 1).fill(255), packet.length % 255])
  const header = 27 + lengths.length
  const out = new Uint8Array(header + packets.reduce((sum, packet) => sum + packet.length, 0))
  const view = new DataView(out.buffer)
  out.set(new TextEncoder().encode("OggS"))
  out[5] = flags
  view.setBigUint64(6, BigInt(position), true)
  view.setUint32(14, SERIAL, true)
  view.setUint32(18, sequence, true)
  out[26] = lengths.length
  out.set(lengths, 27)
  let at = header
  for (const packet of packets) {
    out.set(packet, at)
    at += packet.length
  }
  view.setUint32(22, checksum(out), true)
  return out
}

/** Ogg's CRC-32: polynomial 0x04c11db7, most significant bit first, from 0, with the checksum field as 0. */
const checksum = (bytes: Uint8Array): number => {
  let crc = 0
  for (const byte of bytes) crc = (crc << 8) ^ CRC_TABLE[((crc >>> 24) ^ byte) & 0xff]!
  return crc >>> 0
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
  let crc = i << 24
  for (let bit = 0; bit < 8; bit++) crc = crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1
  return crc >>> 0
})
