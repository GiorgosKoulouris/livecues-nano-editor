// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CodecError } from './errors.ts';
import { messageTypeName } from './messageTypes.ts';
import { decodeAs, decodeMessage, encodeMessage } from './messages.ts';
import { encodeVarint, int32ToVarint, parseFields, readVarint, writeFields } from './proto.ts';
import { toHex, unhex } from './testing.fixtures.ts';

describe('protobuf', () => {
  it('sign-extends a negative int32 to ten bytes', () => {
    expect(toHex(Uint8Array.from(encodeVarint(int32ToVarint(-1))))).toBe(
      'FF FF FF FF FF FF FF FF FF 01',
    );
  });

  it('reads and writes all four wire types', () => {
    const body = unhex('08 96 01 11 01 02 03 04 05 06 07 08 1A 01 41 25 00 00 80 3F');
    expect(writeFields(parseFields(body))).toEqual(body);
  });

  it.each([-1, 1.5, 2 ** 53, 1n << 64n])('refuses the varint %s', (value) => {
    expect(() => encodeVarint(value)).toThrow(CodecError);
  });

  it.each([1.5, 2 ** 31, -(2 ** 31) - 1])('refuses the int32 %s', (value) => {
    expect(() => int32ToVarint(value)).toThrow(CodecError);
  });

  it.each(['80', '00 01', '0B', '12 05 41', '0D 00', 'FF FF FF FF FF FF FF FF FF FF 01'])(
    'refuses the body %s',
    (hex) => {
      expect(() => parseFields(unhex(hex))).toThrow(CodecError);
    },
  );

  it('truncates a varint past 64 bits', () => {
    expect(readVarint(unhex('FF FF FF FF FF FF FF FF FF 7F'), 0).value).toBe((1n << 64n) - 1n);
  });
});

describe('messages', () => {
  it.each([
    // wrong wire type, too large, not an int32, not a bool, bad UTF-8, a repeat
    [3, '1D 00 00 00 00'],
    [1, '08 FF FF FF FF FF FF FF FF 7F'],
    [29, '20 FF FF FF FF 0F'],
    [29, '20 02 20 03'],
    [115, '18 02'],
    [3, '2A 01 FF'],
    [138, '22 01 00'],
    [78, '22 01 80'],
    [2, 'FA 01 01 41 FA 01 01 42'],
    [1, '0A 00'],
    [29, '22 00'],
    [145, '28 01'],
    [32, ''],
    [145, '18 01 2A 00'],
    [78, '20 01'],
    [127, '2A 00'],
    [2, 'F8 03 01'],
  ])('keeps what type %i cannot read in %s', (type, hex) => {
    const message = { type, body: unhex(hex) };
    const decoded = decodeMessage(message);
    if (!decoded) return expect(type).toBe(32);
    expect(encodeMessage(decoded.type, decoded.value as never).body).toEqual(message.body);
  });

  it.each([-1, 1.5])('refuses to encode %s as unsigned', (index) => {
    expect(() => encodeMessage(3, { index })).toThrow(CodecError);
  });

  it('checks the type asked for', () => {
    const message = encodeMessage(4, { status: 1 });
    expect(decodeAs(4, message)).toEqual({ status: 1 });
    expect(() => decodeAs(3, message)).toThrow(CodecError);
  });

  it('names known types and numbers the rest', () => {
    expect(messageTypeName(29)).toBe('SetPresetSlotsRequest');
    expect(messageTypeName(152)).toBe('type 152');
  });
});
