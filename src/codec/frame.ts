/**
 * Framing on C304 (writes) and C305 (notifications).
 *
 * A message is `[protobuf payload][u32 LE message type]`. Each packet carries a
 * `[length & 0xFF, flags]` header, where flags are 0x40 first, 0x80 last and bit 0
 * is bit 8 of the length. A message that fits in one packet is therefore
 * `[len] C0 [payload] [type]`; longer ones are streamed.
 *
 * Protocol ported from DrD85/nano-cortex-editor (MIT, Dominik Schmidt) and the
 * AJs Creations editors and protocol notes (MIT, AJs Creations).
 */
import { CodecError } from './errors.ts';

export type Message = { type: number; body: Uint8Array };

/** The size of a streamed write, header included. */
export const PACKET_SIZE = 500;
const CHUNK_SIZE = PACKET_SIZE - 2;
/** The length field has 9 bits. */
export const MAX_CHUNK_SIZE = 511;
const FIRST = 0x40;
const LAST = 0x80;

/** `[payload][u32 LE type]`: a message without its packet headers. */
export function messageBytes({ type, body }: Message): Uint8Array {
  if (!Number.isInteger(type) || type < 0 || type > 0xffffffff) {
    throw new CodecError(`Not a message type: ${type}`);
  }
  const out = new Uint8Array(body.length + 4);
  out.set(body);
  new DataView(out.buffer).setUint32(body.length, type, true);
  return out;
}

export type SplitOptions = {
  /** Data bytes per packet, or one size per packet (the last one repeats). */
  chunkSize?: number | readonly number[];
  /** Pad the last packet of a streamed message to 500 bytes, as Cortex Cloud does. */
  pad?: boolean;
};

/** The packets that carry a message. */
export function splitMessage(message: Message, options: SplitOptions = {}): Uint8Array[] {
  const { chunkSize = CHUNK_SIZE, pad = false } = options;
  const sizes = typeof chunkSize === 'number' ? [chunkSize] : chunkSize;
  const data = messageBytes(message);
  const packets: Uint8Array[] = [];
  for (let at = 0; at < data.length;) {
    const size = sizes[Math.min(packets.length, sizes.length - 1)] ?? 0;
    if (!Number.isInteger(size) || size < 1 || size > MAX_CHUNK_SIZE) {
      throw new CodecError(`Chunk size out of range: ${size}`);
    }
    const part = data.subarray(at, at + size);
    const first = at === 0;
    at += part.length;
    const last = at >= data.length;
    const padded = pad && last && !first ? Math.max(PACKET_SIZE, part.length + 2) : part.length + 2;
    const packet = new Uint8Array(padded);
    packet[0] = part.length & 0xff;
    packet[1] = (first ? FIRST : 0) | (last ? LAST : 0) | (part.length >> 8);
    packet.set(part, 2);
    packets.push(packet);
  }
  return packets;
}

/** A message in one packet: `[len] C0 [payload] [type]`. */
export function buildFrame(message: Message): Uint8Array {
  const [frame, ...rest] = splitMessage(message);
  if (!frame || rest.length > 0) throw new CodecError('Message too long for one frame');
  return frame;
}

export function messageFromBytes(data: Uint8Array): Message {
  if (data.length < 4) throw new CodecError('Message shorter than its type');
  const end = data.length - 4;
  const type = new DataView(data.buffer, data.byteOffset + end, 4).getUint32(0, true);
  return { type, body: data.slice(0, end) };
}

function chunkOf(packet: Uint8Array): { flags: number; data: Uint8Array } {
  const [low, flags] = packet;
  if (low === undefined || flags === undefined) throw new CodecError('Packet without a header');
  const length = low | ((flags & 1) << 8);
  if (length + 2 > packet.length) throw new CodecError('Packet shorter than its length');
  return { flags, data: packet.subarray(2, 2 + length) };
}

/** Parses a message that fits in one packet. */
export function parseFrame(frame: Uint8Array): Message {
  const { flags, data } = chunkOf(frame);
  if ((flags & (FIRST | LAST)) !== (FIRST | LAST)) throw new CodecError('Not a whole frame');
  return messageFromBytes(data);
}

/**
 * Puts streamed packets back together. `push` returns the message's bytes,
 * `[payload][u32 LE type]` as `next` takes them, once its last packet arrives. A
 * broken packet drops the message in progress and returns null, as does a packet
 * whose first one was missed.
 */
export class Reassembler {
  private chunks: Uint8Array[] | null = null;

  push(packet: Uint8Array): Uint8Array | null {
    try {
      const { flags, data } = chunkOf(packet);
      if (flags & FIRST) this.chunks = [];
      if (!this.chunks) return null;
      this.chunks.push(data.slice());
      if (!(flags & LAST)) return null;
      const whole = new Uint8Array(this.chunks.reduce((n, c) => n + c.length, 0));
      let at = 0;
      for (const chunk of this.chunks) {
        whole.set(chunk, at);
        at += chunk.length;
      }
      this.chunks = null;
      return whole.length < 4 ? null : whole;
    } catch (error) {
      if (!(error instanceof CodecError)) throw error;
      this.chunks = null;
      return null;
    }
  }

  reset(): void {
    this.chunks = null;
  }
}
