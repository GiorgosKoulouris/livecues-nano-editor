/**
 * Every example frame quoted in the AJs Creations protocol notes
 * (nano-cortex-editor-mac `docs/PROTOCOL-NOTES.md`) and phone-app trace
 * (`docs/TRACE-2026-10-09.md`), MIT, Copyright (c) 2026 AJs Creations, with the
 * fields the documents give for it. Abbreviations the documents use (`FF…01` for
 * the -1 varint, a frame quoted by its body only, `…` for a repeated start) are
 * written out.
 */

const M1 = 'FF FF FF FF FF FF FF FF FF 01';
const SELECT = `30 ${M1} 38 ${M1} 40 ${M1}`;
const unchanged = { footswitchA1: -1, footswitchB1: -1, footswitchA2: -1, footswitchB2: -1 };
const f32 = Math.fround;
const select = (presetIndex: number, currentSlot: number) => ({
  context: 0,
  presetIndex,
  ...unchanged,
  currentSlot,
});
const tempo = (screenActive: boolean, bpm: number) => ({
  screenActive,
  global: false,
  tempo: bpm,
  externalClock: false,
});
const metronome = {
  volume: 0,
  muted: true,
  timeSignature: 2,
  note: 0,
  sound: 0,
};

/** Messages v1 uses: a whole frame and its decoded fields. */
export const QUOTED_FRAMES: readonly { hex: string; type: number; value: object }[] = [
  // PROTOCOL-NOTES §4, §7
  { hex: '06 C0 08 01 1F 00 00 00', type: 31, value: { event: 1 } },
  { hex: '06 C0 08 03 01 00 00 00', type: 1, value: { action: 3 } },
  {
    hex: '0C C0 08 03 18 01 20 01 28 01 01 00 00 00',
    type: 1,
    value: { action: 3, omitPresets: 1, omitCaptures: 1, omitIrs: 1 },
  },
  // TRACE §2.2
  {
    hex: '0C C0 08 03 18 01 20 00 28 01 01 00 00 00',
    type: 1,
    value: { action: 3, omitPresets: 1, omitCaptures: 0, omitIrs: 1 },
  },
  // TRACE §2.3
  {
    hex: '10 C0 08 01 20 0D 28 0D 30 03 38 07 40 0F 1D 00 00 00',
    type: 29,
    value: {
      event: 1,
      presetIndex: 13,
      footswitchA1: 13,
      footswitchB1: 3,
      footswitchA2: 7,
      footswitchB2: 15,
    },
  },
  { hex: '06 C0 20 01 1E 00 00 00', type: 30, value: { status: 1 } },
  // TRACE §2.4
  {
    hex: `36 C0 18 00 20 3E 28 ${M1} ${SELECT} 48 04 1D 00 00 00`,
    type: 29,
    value: select(62, 4),
  },
  {
    hex: `36 C0 18 00 20 0D 28 ${M1} ${SELECT} 50 00 1D 00 00 00`,
    type: 29,
    value: { context: 0, presetIndex: 13, ...unchanged, field10: 0 },
  },
  // TRACE §2.5
  {
    hex: '13 C0 08 01 18 3E 2A 09 47 61 70 74 65 73 74 20 41 03 00 00 00',
    type: 3,
    value: { action: 1, index: 62, name: 'Gaptest A' },
  },
  {
    hex: '0A C0 08 06 18 3E 20 01 04 00 00 00',
    type: 4,
    value: { action: 6, index: 62, status: 1 },
  },
  // PROTOCOL-NOTES §10, TRACE §2.11
  {
    hex: `36 C0 18 00 20 ${M1} 28 0E ${SELECT} 48 00 1D 00 00 00`,
    type: 29,
    value: { ...select(-1, 0), footswitchA1: 14 },
  },
  // PROTOCOL-NOTES §11, TRACE §2.6
  { hex: '0F C0 18 01 20 00 2D 00 00 F0 42 30 00 91 00 00 00', type: 145, value: tempo(true, 120) },
  { hex: '0F C0 18 00 20 00 2D 00 00 BA 42 30 00 91 00 00 00', type: 145, value: tempo(false, 93) },
  {
    hex: '0D C0 08 01 18 01 2D 00 00 F0 42 91 00 00 00',
    type: 145,
    value: { event: 1, screenActive: true, tempo: 120 },
  },
  // PROTOCOL-NOTES §11, NanOS 2.3
  {
    hex: '1C C0 18 01 20 00 2D 00 00 F0 42 30 00 3D 00 00 00 00 40 01 48 02 50 00 58 00 91 00 00 00',
    type: 145,
    value: { ...tempo(true, 120), ...metronome },
  },
  {
    hex: '1C C0 18 01 20 00 2D 00 00 F6 42 30 00 3D 00 00 00 00 40 01 48 02 50 00 58 00 91 00 00 00',
    type: 145,
    value: { ...tempo(true, 123), ...metronome },
  },
  {
    hex: '1C C0 18 01 20 00 2D 00 00 F6 42 30 00 3D 00 00 C0 C0 40 00 48 01 50 01 58 01 91 00 00 00',
    type: 145,
    value: {
      ...tempo(true, 123),
      volume: -6,
      muted: false,
      timeSignature: 1,
      note: 1,
      sound: 1,
    },
  },
  { hex: '06 C0 18 00 91 00 00 00', type: 145, value: { screenActive: false } },
  // TRACE §2.12
  {
    hex: '14 C0 08 06 22 0C 00 00 00 3F 00 00 00 3F 00 00 00 3F 8A 00 00 00',
    type: 138,
    value: { action: 6, values: [0.5, 0.5, 0.5] },
  },
  // PROTOCOL-NOTES §13, TRACE §2.13
  { hex: '06 C0 08 03 5B 00 00 00', type: 91, value: { action: 3 } },
  // PROTOCOL-NOTES §14
  { hex: '0A C0 08 04 18 04 20 02 8F 00 00 00', type: 143, value: { action: 4, from: 4, to: 2 } },
  // PROTOCOL-NOTES §16
  {
    hex: '0F C0 08 01 18 01 20 01 2D 11 11 01 3F 63 00 00 00',
    type: 99,
    value: { event: 1, slot: 1, param: 1, value: f32((0.1 + 12) / 24) },
  },
  {
    hex: '0F C0 08 01 18 04 20 04 2D 3D 0A D7 3E 63 00 00 00',
    type: 99,
    value: { event: 1, slot: 4, param: 4, value: f32(0.42) },
  },
];

/** Messages v1 uses that the documents quote as a body only. */
export const QUOTED_BODIES: readonly { hex: string; type: number; value: object }[] = [
  // PROTOCOL-NOTES §9
  { hex: '08 02 18 3E', type: 50, value: { itemKind: 2, index: 62 } },
  // PROTOCOL-NOTES §13
  { hex: '08 03 18 C4 82 A5 D6 06', type: 46, value: { action: 3, unixTime: 1791574340 } },
];

/**
 * Frames of messages v1 does not use: type and raw fields. A number is a varint,
 * `{ f32 }` a float and a string the hex of a length-delimited field.
 */
export type RawValue = number | string | { f32: number };
export const OTHER_FRAMES: readonly {
  hex: string;
  type: number;
  fields: readonly (readonly [number, RawValue])[];
}[] = [
  // TRACE §2.1
  { hex: '06 C0 08 03 36 00 00 00', type: 54, fields: [[1, 3]] },
  {
    hex: '08 C0 08 03 18 01 37 00 00 00',
    type: 55,
    fields: [
      [1, 3],
      [3, 1],
    ],
  },
  // TRACE §2.7, PROTOCOL-NOTES §13
  {
    hex: '08 C0 18 0B 28 01 11 00 00 00',
    type: 17,
    fields: [
      [3, 11],
      [5, 1],
    ],
  },
  {
    hex: '08 C0 18 00 28 01 11 00 00 00',
    type: 17,
    fields: [
      [3, 0],
      [5, 1],
    ],
  },
  // TRACE §2.8, PROTOCOL-NOTES §12
  {
    hex: '0F C0 18 3D 22 07 08 00 10 00 18 FF 01 3E 00 00 00',
    type: 62,
    fields: [
      [3, 61],
      [4, '08 00 10 00 18 FF 01'],
    ],
  },
  {
    hex: '18 C0 18 3D 22 07 08 00 10 00 18 FF 01 2A 07 08 00 10 00 18 FF 01 3E 00 00 00',
    type: 62,
    fields: [
      [3, 61],
      [4, '08 00 10 00 18 FF 01'],
      [5, '08 00 10 00 18 FF 01'],
    ],
  },
  {
    hex: '0F C0 18 3D 72 07 0A 05 08 00 10 D8 04 3E 00 00 00',
    type: 62,
    fields: [
      [3, 61],
      [14, '0A 05 08 00 10 D8 04'],
    ],
  },
  {
    hex: '0F C0 18 3D 72 07 0A 05 08 00 10 B5 05 3E 00 00 00',
    type: 62,
    fields: [
      [3, 61],
      [14, '0A 05 08 00 10 B5 05'],
    ],
  },
  {
    hex: '0F C0 18 3D 8A 01 06 12 04 08 00 10 01 3E 00 00 00',
    type: 62,
    fields: [
      [3, 61],
      [17, '12 04 08 00 10 01'],
    ],
  },
  {
    hex: '0F C0 18 3D 8A 01 06 12 04 08 00 10 00 3E 00 00 00',
    type: 62,
    fields: [
      [3, 61],
      [17, '12 04 08 00 10 00'],
    ],
  },
  { hex: '06 C0 18 3D 3E 00 00 00', type: 62, fields: [[3, 61]] },
  // TRACE §2.9, PROTOCOL-NOTES §13
  {
    hex: '08 C0 08 01 48 00 43 00 00 00',
    type: 67,
    fields: [
      [1, 1],
      [9, 0],
    ],
  },
  {
    hex: '0E C0 08 01 20 99 01 75 8D 99 26 C1 43 00 00 00',
    type: 67,
    fields: [
      [1, 1],
      [4, 153],
      [14, { f32: -10.41 }],
    ],
  },
  {
    hex: '0E C0 08 01 20 99 01 75 00 00 C0 C0 43 00 00 00',
    type: 67,
    fields: [
      [1, 1],
      [4, 153],
      [14, { f32: -6 }],
    ],
  },
  {
    hex: '08 C0 08 01 60 01 43 00 00 00',
    type: 67,
    fields: [
      [1, 1],
      [12, 1],
    ],
  },
  {
    hex: '08 C0 08 01 60 00 43 00 00 00',
    type: 67,
    fields: [
      [1, 1],
      [12, 0],
    ],
  },
  {
    hex: '08 C0 08 01 68 01 43 00 00 00',
    type: 67,
    fields: [
      [1, 1],
      [13, 1],
    ],
  },
  {
    hex: '08 C0 08 01 68 00 43 00 00 00',
    type: 67,
    fields: [
      [1, 1],
      [13, 0],
    ],
  },
  {
    hex: '08 C0 08 01 18 01 44 00 00 00',
    type: 68,
    fields: [
      [1, 1],
      [3, 1],
    ],
  },
  // TRACE §2.10
  {
    hex: '08 C0 08 01 18 01 1B 00 00 00',
    type: 27,
    fields: [
      [1, 1],
      [3, 1],
    ],
  },
  {
    hex: '08 C0 08 01 28 01 40 00 00 00',
    type: 64,
    fields: [
      [1, 1],
      [5, 1],
    ],
  },
  {
    hex: '0A C0 08 01 18 01 28 01 40 00 00 00',
    type: 64,
    fields: [
      [1, 1],
      [3, 1],
      [5, 1],
    ],
  },
  {
    hex: '08 C0 18 00 20 01 1B 00 00 00',
    type: 27,
    fields: [
      [3, 0],
      [4, 1],
    ],
  },
  // PROTOCOL-NOTES §15
  {
    hex: '11 C0 08 02 22 09 08 00 12 05 4D 79 20 49 52 52 00 00 00',
    type: 82,
    fields: [
      [1, 2],
      [4, '08 00 12 05 4D 79 20 49 52'],
    ],
  },
  {
    hex: '13 C0 1A 0B 08 00 12 07 34 31 32 20 56 33 30 40 01 9E 00 00 00',
    type: 158,
    fields: [
      [3, '08 00 12 07 34 31 32 20 56 33 30'],
      [8, 1],
    ],
  },
];

/** PROTOCOL-NOTES §12: quoted as a body only. */
export const OTHER_BODIES: typeof OTHER_FRAMES = [
  {
    hex: '08 03 18 3D',
    type: 60,
    fields: [
      [1, 3],
      [3, 61],
    ],
  },
];

/** TRACE §2.10: the knob write that restores gain after capture mode (flag 1). */
export const CAPTURE_MODE_WRITE = '0A C0 18 00 20 7F 28 01 1A 00 00 00';

/**
 * TRACE §2.9 quotes the settings reply (type 66) with a gap, so only both ends can
 * be checked.
 */
export const TRUNCATED_SETTINGS_REPLY = {
  start: '36 C0 08 01 18 01 2A 16 4E 65',
  end: '30 99 01 38 01 40 01 58 00 60 01 68 81 01 70 01 8D 01 00 00 C0 C0 42 00 00 00',
};
