/**
 * The small part of protobuf that the Nano Cortex uses.
 *
 * Protocol ported from DrD85/nano-cortex-editor (MIT, Dominik Schmidt) and the
 * AJs Creations editors and protocol notes (MIT, AJs Creations).
 */
import { CodecError } from './errors.ts';

export type RawField =
  { field: number; wire: 0; value: bigint } | { field: number; wire: 1 | 2 | 5; bytes: Uint8Array };

export function encodeVarint(value: number | bigint): number[] {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) {
    throw new CodecError(`Not an integer: ${value}`);
  }
  let rest = BigInt(value);
  if (rest < 0n || rest >= 1n << 64n) throw new CodecError(`Varint out of range: ${value}`);
  const out: number[] = [];
  while (rest > 0x7fn) {
    out.push(Number(rest & 0x7fn) | 0x80);
    rest >>= 7n;
  }
  out.push(Number(rest));
  return out;
}

export function readVarint(bytes: Uint8Array, offset: number): { value: bigint; next: number } {
  let value = 0n;
  for (let i = 0; i < 10; i++) {
    const byte = bytes[offset + i];
    if (byte === undefined) break;
    value |= BigInt(byte & 0x7f) << BigInt(7 * i);
    if (byte < 0x80) return { value: BigInt.asUintN(64, value), next: offset + i + 1 };
  }
  throw new CodecError('Truncated or overlong varint');
}

/** A protobuf int32 as the varint value on the wire: negatives are sign-extended to 64 bits. */
export function int32ToVarint(value: number): bigint {
  if (!Number.isInteger(value) || value < -(2 ** 31) || value >= 2 ** 31) {
    throw new CodecError(`Not an int32: ${value}`);
  }
  return BigInt.asUintN(64, BigInt(value));
}

export function float32LE(value: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setFloat32(0, value, true);
  return out;
}

export function readFloat32LE(bytes: Uint8Array, offset = 0): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getFloat32(offset, true);
}

export function parseFields(bytes: Uint8Array): RawField[] {
  const fields: RawField[] = [];
  let at = 0;
  while (at < bytes.length) {
    const tag = readVarint(bytes, at);
    const field = Number(tag.value >> 3n);
    const wire = Number(tag.value & 7n);
    at = tag.next;
    if (field === 0) throw new CodecError('Field number 0');
    if (wire === 0) {
      const { value, next } = readVarint(bytes, at);
      fields.push({ field, wire, value });
      at = next;
      continue;
    }
    let length: number;
    if (wire === 1) length = 8;
    else if (wire === 5) length = 4;
    else if (wire === 2) {
      const prefix = readVarint(bytes, at);
      length = Number(prefix.value);
      at = prefix.next;
    } else throw new CodecError(`Unsupported wire type ${wire}`);
    if (at + length > bytes.length) throw new CodecError(`Field ${field} runs past the end`);
    fields.push({ field, wire, bytes: bytes.slice(at, at + length) });
    at += length;
  }
  return fields;
}

export function writeFields(fields: readonly RawField[]): Uint8Array {
  const out: number[] = [];
  for (const f of fields) {
    for (const b of encodeVarint(f.field * 8 + f.wire)) out.push(b);
    if (f.wire === 0) {
      for (const b of encodeVarint(f.value)) out.push(b);
      continue;
    }
    if (f.wire === 2) for (const b of encodeVarint(f.bytes.length)) out.push(b);
    for (const b of f.bytes) out.push(b);
  }
  return Uint8Array.from(out);
}
