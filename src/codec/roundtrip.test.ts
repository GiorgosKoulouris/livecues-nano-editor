// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildFrame,
  MAX_CHUNK_SIZE,
  messageFromBytes,
  parseFrame,
  Reassembler,
  splitMessage,
  type Message,
} from './frame.ts';
import { decodeMessage, encodeMessage, SCHEMAS, type KnownType } from './messages.ts';
import type { Kind, Schema } from './schema.ts';

const TYPES = Object.keys(SCHEMAS).map(Number) as KnownType[];

const uint = fc.oneof(fc.nat(300), fc.maxSafeNat());
const int32 = fc.oneof(fc.constant(-1), fc.integer({ min: -(2 ** 31), max: 2 ** 31 - 1 }));
const float = fc.float({ noNaN: true });
// Whole code points, so no lone surrogates.
const text = fc.string({ unit: 'binary', maxLength: 24 }).filter((s) => !/\p{Surrogate}/u.test(s));
const blob = fc.uint8Array({ maxLength: 24 });

/**
 * The values a field takes, found by asking its kind what it makes of a sample. A new
 * schema field is covered without touching this test.
 */
function arbitraryFor(kind: Kind<unknown>) {
  const nestedSchema = (kind as { schema?: Schema }).schema;
  let one: fc.Arbitrary<unknown>;
  if (nestedSchema) one = valueOf(nestedSchema);
  else {
    const varint = kind.decode({ field: kind.field, wire: 0, value: 1n });
    const fixed = kind.decode({ field: kind.field, wire: 5, bytes: new Uint8Array(4) });
    const delimited = kind.decode({ field: kind.field, wire: 2, bytes: new Uint8Array([0xff]) });
    const four = kind.decode({ field: kind.field, wire: 2, bytes: new Uint8Array(4) });
    if (typeof varint === 'boolean') one = fc.boolean();
    else if (typeof varint === 'number') {
      const negative = kind.decode({ field: kind.field, wire: 0, value: (1n << 64n) - 1n });
      one = negative === -1 ? int32 : uint;
    } else if (fixed !== undefined) one = float;
    else if (delimited instanceof Uint8Array) one = blob;
    else if (Array.isArray(four)) one = fc.array(float, { maxLength: 14 });
    else if (typeof four === 'string') one = text;
    else throw new Error(`No arbitrary for field ${kind.field}`);
  }
  return kind.repeated ? fc.array(one, { minLength: 1, maxLength: 3 }) : one;
}

function valueOf(schema: Schema): fc.Arbitrary<Record<string, unknown>> {
  const fields = Object.fromEntries(
    Object.entries(schema).map(([name, kind]) => [name, arbitraryFor(kind)]),
  );
  return fc.record(fields, { requiredKeys: [] }).map((value) => ({ ...value }));
}

/** A field no schema names, as a newer firmware might send. */
const unknownField = fc.record({
  field: fc.integer({ min: 200, max: 400 }),
  wire: fc.constant(0 as const),
  value: fc.bigInt({ min: 0n, max: (1n << 64n) - 1n }),
});

const chunkSizes = fc.array(fc.integer({ min: 1, max: MAX_CHUNK_SIZE }), {
  minLength: 1,
  maxLength: 8,
});

function reassemble(packets: Uint8Array[]): Message {
  const reassembler = new Reassembler();
  const results = packets.map((packet) => reassembler.push(packet));
  expect(results.slice(0, -1).every((result) => result === null)).toBe(true);
  return messageFromBytes(results.at(-1)!);
}

describe.each(TYPES)('message type %i', (type) => {
  const values = fc.tuple(
    valueOf(SCHEMAS[type] as Schema),
    fc.array(unknownField, { maxLength: 2 }),
  );
  const arbitrary = values.map(([value, unknown]) =>
    unknown.length ? { ...value, unknown: [...unknown].sort((a, b) => a.field - b.field) } : value,
  );

  it('decodes what it encodes', () => {
    fc.assert(
      fc.property(arbitrary, (value) => {
        const decoded = decodeMessage(encodeMessage(type, value as never))!;
        // Floats come back at 32-bit precision, which the arbitrary already has.
        expect(decoded).toEqual({ type, value });
      }),
    );
  });

  it('encodes what it decodes', () => {
    fc.assert(
      fc.property(arbitrary, (value) => {
        const bytes = encodeMessage(type, value as never);
        const decoded = decodeMessage(bytes)!;
        expect(encodeMessage(decoded.type, decoded.value as never)).toEqual(bytes);
      }),
    );
  });

  it('survives streaming at random chunk boundaries', () => {
    fc.assert(
      fc.property(arbitrary, chunkSizes, fc.boolean(), (value, chunkSize, pad) => {
        const message = encodeMessage(type, value as never);
        expect(reassemble(splitMessage(message, { chunkSize, pad }))).toEqual(message);
      }),
    );
  });
});

describe('framing', () => {
  const message = fc.record({
    type: fc.nat(0xffffffff),
    body: fc.uint8Array({ maxLength: 3000 }),
  });

  it('splits and reassembles any message', () => {
    fc.assert(
      fc.property(message, chunkSizes, fc.boolean(), (m, chunkSize, pad) => {
        expect(reassemble(splitMessage(m, { chunkSize, pad }))).toEqual(m);
      }),
    );
  });

  it('builds and parses single frames both ways', () => {
    const short = fc.record({ type: fc.nat(0xffffffff), body: fc.uint8Array({ maxLength: 494 }) });
    fc.assert(
      fc.property(short, (m) => {
        const frame = buildFrame(m);
        expect(parseFrame(frame)).toEqual(m);
        expect(buildFrame(parseFrame(frame))).toEqual(frame);
      }),
    );
  });
});
