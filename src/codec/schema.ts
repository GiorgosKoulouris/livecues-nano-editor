/**
 * Typed protobuf messages. Every field is optional and its presence is kept: the
 * pedal leaves zeroes out while some writes send them, and both must survive a
 * decode and encode. Fields a schema does not name (or cannot read) are kept raw
 * in `unknown`.
 *
 * Ported from DrD85/nano-cortex-editor (MIT, Dominik Schmidt) and the AJs Creations
 * editors and protocol notes (MIT, AJs Creations).
 */
import { CodecError } from './errors.ts';
import {
  float32LE,
  int32ToVarint,
  parseFields,
  readFloat32LE,
  writeFields,
  type RawField,
} from './proto.ts';

type Payload = { wire: 0; value: bigint } | { wire: 1 | 2 | 5; bytes: Uint8Array };

export type Kind<T> = {
  field: number;
  repeated: boolean;
  encode(value: T): Payload;
  /** `undefined` when the payload cannot be read without loss. */
  decode(raw: RawField): T | undefined;
};

export type Schema = Record<string, Kind<unknown>>;

export type Value<S extends Schema> = {
  [K in keyof S]?: S[K] extends Kind<unknown> & { decode(raw: RawField): infer T }
    ? S[K]['repeated'] extends true
      ? Exclude<T, undefined>[]
      : Exclude<T, undefined>
    : never;
} & { unknown?: RawField[] };

type Single<T> = Kind<T> & { repeated: false };
type Many<T> = Kind<T> & { repeated: true };

function kind<T>(
  field: number,
  encode: (value: T) => Payload,
  decode: (raw: RawField) => T | undefined,
): Single<T> {
  return { field, repeated: false, encode, decode };
}

export const repeated = <T>(inner: Single<T>): Many<T> => ({ ...inner, repeated: true });

const varint = (value: bigint): Payload => ({ wire: 0, value });
const delimited = (bytes: Uint8Array): Payload => ({ wire: 2, bytes });

export const uint = (field: number) =>
  kind<number>(
    field,
    (value) => {
      if (!Number.isSafeInteger(value) || value < 0) {
        throw new CodecError(`Field ${field} is not an unsigned integer: ${value}`);
      }
      return varint(BigInt(value));
    },
    (raw) =>
      raw.wire === 0 && raw.value <= BigInt(Number.MAX_SAFE_INTEGER)
        ? Number(raw.value)
        : undefined,
  );

export const int32 = (field: number) =>
  kind<number>(
    field,
    (value) => varint(int32ToVarint(value)),
    (raw) => {
      if (raw.wire !== 0) return undefined;
      const value = BigInt.asIntN(32, raw.value);
      return BigInt.asUintN(64, value) === raw.value ? Number(value) : undefined;
    },
  );

export const bool = (field: number) =>
  kind<boolean>(
    field,
    (value) => varint(value ? 1n : 0n),
    (raw) => (raw.wire === 0 && raw.value <= 1n ? raw.value === 1n : undefined),
  );

export const float = (field: number) =>
  kind<number>(
    field,
    (value) => ({ wire: 5, bytes: float32LE(value) }),
    (raw) => (raw.wire === 5 ? readFloat32LE(raw.bytes) : undefined),
  );

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export const string = (field: number) =>
  kind<string>(
    field,
    (value) => delimited(utf8Encoder.encode(value)),
    (raw) => {
      if (raw.wire !== 2) return undefined;
      try {
        return utf8Decoder.decode(raw.bytes);
      } catch {
        return undefined;
      }
    },
  );

export const bytes = (field: number) =>
  kind<Uint8Array>(field, delimited, (raw) => (raw.wire === 2 ? raw.bytes : undefined));

export const packedFloats = (field: number) =>
  kind<number[]>(
    field,
    (values) => {
      const out = new Uint8Array(values.length * 4);
      values.forEach((value, i) => out.set(float32LE(value), i * 4));
      return delimited(out);
    },
    (raw) =>
      raw.wire === 2 && raw.bytes.length % 4 === 0
        ? Array.from({ length: raw.bytes.length / 4 }, (_, i) => readFloat32LE(raw.bytes, i * 4))
        : undefined,
  );

export const nested = <S extends Schema>(field: number, schema: S) => ({
  /** The inner message, for code that walks a schema. */
  schema,
  ...kind<Value<S>>(
    field,
    (value) => delimited(encodeValue(schema, value)),
    (raw) => {
      if (raw.wire !== 2) return undefined;
      try {
        return decodeValue(schema, raw.bytes);
      } catch (error) {
        if (error instanceof CodecError) return undefined;
        throw error;
      }
    },
  ),
});

export function encodeValue<S extends Schema>(schema: S, value: Value<S>): Uint8Array {
  const fields: RawField[] = [];
  const values = value as Record<string, unknown>;
  for (const [name, kindOf] of Object.entries(schema)) {
    const item = values[name];
    if (item === undefined) continue;
    const { field, repeated, encode } = kindOf as Kind<unknown>;
    for (const one of repeated ? (item as unknown[]) : [item]) {
      fields.push({ field, ...encode(one) });
    }
  }
  // After the named ones, so that a repeat of a singular field stays second.
  fields.push(...(value.unknown ?? []));
  // Stable, so fields with the same number keep their order.
  fields.sort((a, b) => a.field - b.field);
  return writeFields(fields);
}

export function decodeValue<S extends Schema>(schema: S, body: Uint8Array): Value<S> {
  const byField = new Map(
    Object.entries(schema).map(([name, k]) => [k.field, { name, kind: k as Kind<unknown> }]),
  );
  const value: Record<string, unknown> = {};
  const unknown: RawField[] = [];
  for (const raw of parseFields(body)) {
    const known = byField.get(raw.field);
    const decoded = known?.kind.decode(raw);
    if (!known || decoded === undefined) unknown.push(raw);
    else if (known.kind.repeated) ((value[known.name] ??= []) as unknown[]).push(decoded);
    else if (value[known.name] === undefined) value[known.name] = decoded;
    else unknown.push(raw);
  }
  if (unknown.length > 0) value.unknown = unknown;
  return value as Value<S>;
}
