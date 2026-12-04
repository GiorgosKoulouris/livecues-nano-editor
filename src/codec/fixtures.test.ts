// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildFrame, parseFrame, type Message } from './frame.ts';
import { decodeFrame, decodeMessage, encodeMessage, type DecodedMessage } from './messages.ts';
import { parseFields, readFloat32LE, writeFields, type RawField } from './proto.ts';
import {
  CAPTURE_MODE_WRITE,
  OTHER_BODIES,
  OTHER_FRAMES,
  QUOTED_BODIES,
  QUOTED_FRAMES,
  TRUNCATED_SETTINGS_REPLY,
  type RawValue,
} from './quoted.fixtures.ts';
import { RECORDED_BODIES, RECORDED_DUMPS, RECORDED_FRAMES } from './recorded.fixtures.ts';
import { initialState, next } from './state.ts';
import { toHex, unbase64, unhex } from './testing.fixtures.ts';

const reencode = ({ type, value }: DecodedMessage) => encodeMessage(type, value as never);

function expectRaw(fields: RawField[], expected: readonly (readonly [number, RawValue])[]) {
  expect(fields.map((f) => f.field)).toEqual(expected.map(([field]) => field));
  expected.forEach(([, value], i) => {
    const actual = fields[i]!;
    if (typeof value === 'number') expect(actual).toMatchObject({ value: BigInt(value) });
    else if (actual.wire === 0) throw new Error('Expected bytes');
    else if (typeof value === 'string') expect(toHex(actual.bytes)).toBe(value);
    else expect(readFloat32LE(actual.bytes)).toBeCloseTo(value.f32, 2);
  });
}

describe('frames quoted in the AJs notes and trace', () => {
  it.each(QUOTED_FRAMES)('$hex', ({ hex, type, value }) => {
    const decoded = decodeFrame(unhex(hex))!;
    expect(decoded).toEqual({ type, value });
    expect(toHex(buildFrame(reencode(decoded)))).toBe(hex);
  });

  it.each(QUOTED_BODIES)('body $hex', ({ hex, type, value }) => {
    const decoded = decodeMessage({ type, body: unhex(hex) })!;
    expect(decoded).toEqual({ type, value });
    expect(toHex(reencode(decoded).body)).toBe(hex);
  });

  it.each(OTHER_FRAMES)('$hex', ({ hex, type, fields }) => {
    const message = parseFrame(unhex(hex));
    expect(message.type).toBe(type);
    const raw = parseFields(message.body);
    expectRaw(raw, fields);
    expect(toHex(buildFrame({ type, body: writeFields(raw) }))).toBe(hex);
  });

  it.each(OTHER_BODIES)('body $hex', ({ hex, fields }) => {
    const raw = parseFields(unhex(hex));
    expectRaw(raw, fields);
    expect(toHex(writeFields(raw))).toBe(hex);
  });

  it('decodes the capture-mode knob write', () => {
    const decoded = decodeFrame(unhex(CAPTURE_MODE_WRITE))!;
    expect(decoded).toEqual({ type: 26, value: { control: 0, value: 127, flag: 1 } });
    expect(toHex(buildFrame(reencode(decoded)))).toBe(CAPTURE_MODE_WRITE);
  });

  it('reads both ends of the settings reply quoted with a gap', () => {
    const { start, end } = TRUNCATED_SETTINGS_REPLY;
    expect(unhex(start)[0]).toBe(0x36);
    expect(unhex(end).slice(-4)).toEqual(unhex('42 00 00 00'));
  });
});

/** Re-encodes through the typed codec where v1 uses the type, raw fields otherwise. */
function expectLossless(message: Message) {
  const decoded = decodeMessage(message);
  const body = decoded ? reencode(decoded).body : writeFields(parseFields(message.body));
  expect(toHex(body)).toBe(toHex(message.body));
}

describe('recorded frames', () => {
  it.each(RECORDED_FRAMES)('%s', (hex) => {
    const message = parseFrame(unhex(hex));
    expectLossless(message);
    expect(toHex(buildFrame(message))).toBe(hex);
  });

  it.each(Object.entries(RECORDED_BODIES))('%s', (_name, { type, hex }) => {
    expectLossless({ type, body: unhex(hex) });
  });

  it.each(Object.entries(RECORDED_DUMPS))('%s', (_name, { type, base64 }) => {
    expectLossless({ type, body: unbase64(base64) });
  });

  it('reads the metadata dump, records included', () => {
    const decoded = decodeMessage({ type: 2, body: unbase64(RECORDED_DUMPS.metadataDump.base64) });
    if (decoded?.type !== 2) throw new Error('Not a state dump');
    const { value } = decoded;
    expect(value.captures).toHaveLength(25);
    expect(value.presets).toHaveLength(64);
    expect(value.irs).toHaveLength(5);
    expect(value.firmware).toBe('2.2.1');
    expect(value.captures![0]!.name).toBe("CA John's Ch1 1");
    expect(value.presets![0]).toMatchObject({ name: expect.any(String) });
    expect(value.irs![0]).toMatchObject({ shortName: expect.any(String) });
  });

  it('reads every named field of the recorded state dumps', () => {
    for (const name of ['dumpAfterSave', 'lastDump'] as const) {
      const decoded = decodeMessage({ type: 2, body: unbase64(RECORDED_DUMPS[name].base64) });
      if (decoded?.type !== 2) throw new Error('Not a state dump');
      const { value } = decoded;
      // Fields no source explains stay raw; a named one landing there means a wrong kind.
      const unexplained = (value.unknown ?? []).map((f) => f.field);
      for (const named of [3, 13, 24, 31, 32, 33, 41, 44, 46, 48, 53, 56]) {
        expect(unexplained).not.toContain(named);
      }
      expect(value.firmware).toBe('2.2.1');
      expect(value.fxBypass).toHaveLength(5);
    }
  });

  it('reads the Library', () => {
    const decoded = decodeMessage({ type: 77, body: unbase64(RECORDED_DUMPS.libraryLater.base64) });
    if (decoded?.type !== 77) throw new Error('Not a Library reply');
    expect(decoded.value.factoryCaptures![0]!.name).toBe("CA John's Ch1 1");
    expect(decoded.value.userCaptures).toHaveLength(3);
    expect(decoded.value.factoryIrs!.length).toBeGreaterThan(0);
  });

  it('reads the cab settings reply', () => {
    const cabReply = RECORDED_FRAMES.find((hex) => hex.endsWith(' 60 00 00 00'))!;
    expect(decodeFrame(unhex(cabReply))).toMatchObject({
      type: 96,
      value: {
        cab: { index: 5, name: "412 Brit TV GB75Hz '69", position: 3, mic: 'Dynamic 57' },
        mics: ['Condenser 184', 'Condenser 414', 'Dynamic 421', 'Dynamic 57', 'Ribbon 160'],
        params: { level: expect.any(Number), lowPass: 1 },
      },
    });
  });

  it('reads a value the cab settings reply leaves out as travel 0', () => {
    const cabReply = RECORDED_FRAMES.find((hex) => hex.endsWith(' 60 00 00 00'))!;
    // The high pass sits at its 20 Hz minimum, so the pedal sends none.
    const { cabSettings } = next(initialState(), { received: unhex(cabReply).subarray(2) });
    expect(cabSettings).toMatchObject({ highPass: 20, lowPass: 20000 });
  });
});
