// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CodecError } from './errors.ts';
import {
  buildFrame,
  messageBytes,
  parseFrame,
  Reassembler,
  splitMessage,
  type Message,
} from './frame.ts';
import { toHex, unhex } from './testing.fixtures.ts';

const long: Message = { type: 2, body: Uint8Array.from({ length: 1000 }, (_, i) => i & 0xff) };

describe('streaming', () => {
  it('cuts 500-byte packets with a length and flags header', () => {
    const packets = splitMessage(long);
    expect(packets.map((p) => p.length)).toEqual([500, 500, 10]);
    expect(packets.map((p) => toHex(p.slice(0, 2)))).toEqual(['F2 41', 'F2 01', '08 80']);
  });

  it('pads the last packet of a streamed message only', () => {
    expect(splitMessage(long, { pad: true }).map((p) => p.length)).toEqual([500, 500, 500]);
    expect(splitMessage({ type: 1, body: new Uint8Array() }, { pad: true })[0]).toHaveLength(6);
  });

  it('sets bit 8 of the length on a long single frame', () => {
    const frame = buildFrame({ type: 1, body: new Uint8Array(300) });
    expect(toHex(frame.slice(0, 2))).toBe('30 C1');
  });

  it('ignores packets until a first one', () => {
    const reassembler = new Reassembler();
    const [first, middle, last] = splitMessage(long);
    expect(reassembler.push(middle!)).toBeNull();
    expect(reassembler.push(last!)).toBeNull();
    reassembler.push(first!);
    reassembler.push(middle!);
    expect(reassembler.push(last!)).toEqual(messageBytes(long));
  });

  it('drops a message on reset, a new first packet or a broken one', () => {
    const [first, middle, last] = splitMessage(long);
    const reassembler = new Reassembler();
    reassembler.push(first!);
    reassembler.reset();
    expect(reassembler.push(last!)).toBeNull();

    reassembler.push(first!);
    const short = { type: 91, body: new Uint8Array() };
    expect(reassembler.push(buildFrame(short))).toEqual(messageBytes(short));

    for (const broken of ['', '05', 'FF 00 01']) {
      reassembler.push(first!);
      expect(reassembler.push(broken ? unhex(broken) : new Uint8Array())).toBeNull();
      expect(reassembler.push(middle!)).toBeNull();
      expect(reassembler.push(last!)).toBeNull();
    }
    expect(reassembler.push(unhex('02 C0 01 00'))).toBeNull();
  });

  it('passes on errors that are not about the bytes', () => {
    expect(() => new Reassembler().push(null as never)).toThrow(TypeError);
  });

  it('refuses what it cannot frame', () => {
    expect(() => buildFrame(long)).toThrow(CodecError);
    expect(() => buildFrame({ type: 1, body: new Uint8Array(495) })).toThrow(CodecError);
    expect(() => splitMessage(long, { chunkSize: 0 })).toThrow(CodecError);
    expect(() => splitMessage(long, { chunkSize: 512 })).toThrow(CodecError);
    expect(() => splitMessage(long, { chunkSize: [] })).toThrow(CodecError);
    expect(() => splitMessage({ type: -1, body: new Uint8Array() })).toThrow(CodecError);
    expect(() => parseFrame(splitMessage(long)[0]!)).toThrow(CodecError);
    expect(() => parseFrame(unhex('02 C0 01 00'))).toThrow(CodecError);
  });
});
