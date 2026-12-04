// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as c from './commands.ts';
import { FX_BLOCKS, FX_MODELS, fxModelById } from './fx.ts';
import { decodeFrame } from './messages.ts';
import { RECORDED_WRITES } from './recorded.fixtures.ts';
import { toHex } from './testing.fixtures.ts';
import { cabFilterToTravel, cabLevelToTravel } from './values.ts';

const footswitches = { a1: 13, b1: 3, a2: 7, b2: 15 };

describe('writes match the recorded ones', () => {
  const cases: [keyof typeof RECORDED_WRITES, Uint8Array][] = [
    ['Current preset state request', c.stateRequest()],
    ['Amp gain = 150', c.setAmpKnob('gain', 150)],
    ['Capture volume -3.0 dB', c.setCaptureVolume(-3)],
    ['Gate reduction 70%', c.setGateReduction(70, '2.2.1')],
    ['Gate ON', c.setGateEnabled(true)],
    ['Pre FX 1 model select Green 808', c.setFxModel('pre1', 27)],
    ['Pre FX 1 ON', c.setFxEnabled('pre1', true)],
    ['Pre FX 1 param Overdrive=10.0', c.setFxParam('pre1', fxModelById(27)!, 0, 10)],
    ['Pre FX 1 param refresh', c.fxParamReadRequest('pre1')],
    ['08C0 capture change 25', c.selectCaptureSlot(25)],
    ['Cab/IR slot select 3', c.selectCabSlot(3)],
    ['Cab/IR param refresh slot 3', c.cabSettingsRequest(0, 3)],
    ['save preset 64', c.savePreset(63, 'Empty')],
    ['Library content request', c.libraryRequest()],
    [
      'Load library capture "Anima Fuzz 8" into slot 25',
      c.loadCaptureSlot(25, { source: 'factory', index: 24, name: 'Anima Fuzz 8' }),
    ],
    [
      'Load library cab "810 Amped VT Aln 70s" into cab slot 5',
      c.loadCabSlot(5, { source: 'factory', index: 9, name: '810 Amped VT Aln 70s' }),
    ],
    ['Preset change 64', c.selectPreset(63, footswitches)],
    ['Rename preset 64', c.renamePreset(63, 'Claude Test 64')],
    ['Tuner on', c.tunerOn({ reference: 440, live: true, muted: true })],
    ['Tuner off', c.tunerOff()],
  ];
  it.each(cases)('%s', (label, frame) => {
    expect(toHex(frame)).toBe(RECORDED_WRITES[label]);
  });
});

describe('writes match the frames in the notes', () => {
  const M1 = 'FF FF FF FF FF FF FF FF FF 01';
  const metronome = { muted: true, volume: 0, timeSignature: 2, note: 0, sound: 0 };
  it.each([
    ['metadata request', c.metadataRequest(), '06 C0 08 03 01 00 00 00'],
    ['preset list', c.presetListRequest(), '0C C0 08 03 18 00 20 01 28 01 01 00 00 00'],
    ['device info', c.deviceInfoRequest(1791574340), '0C C0 08 03 18 C4 82 A5 D6 06 2E 00 00 00'],
    ['keep-alive', c.keepAlive(), '06 C0 08 03 5B 00 00 00'],
    ['ack', c.ackPresetChange(), '06 C0 20 01 1E 00 00 00'],
    ['delete', c.deletePreset(62), '08 C0 08 02 18 3E 32 00 00 00'],
    ['move', c.movePreset(4, 2), '0A C0 08 04 18 04 20 02 8F 00 00 00'],
    [
      'assign',
      c.assignFootswitch('a1', 14),
      `36 C0 18 00 20 ${M1} 28 0E 30 ${M1} 38 ${M1} 40 ${M1} 48 00 1D 00 00 00`,
    ],
    ['live tempo', c.setTempo(120, true), '0F C0 18 01 20 00 2D 00 00 F0 42 30 00 91 00 00 00'],
    ['preset tempo', c.setTempo(93, false), '0F C0 18 00 20 00 2D 00 00 BA 42 30 00 91 00 00 00'],
    [
      'tempo screen',
      c.tempoScreen(120, false, metronome),
      '1C C0 18 01 20 00 2D 00 00 F0 42 30 00 3D 00 00 00 00 40 01 48 02 50 00 58 00 91 00 00 00',
    ],
    ['tempo screen close', c.tempoScreenClose(), '06 C0 18 00 91 00 00 00'],
    // v1.19's layouts
    ['bypass capture', c.bypassCapture(), '08 C0 18 01 20 00 1C 00 00 00'],
  ])('%s', (_name, frame, hex) => {
    expect(toHex(frame)).toBe(hex);
  });
});

describe('writes the sources give no whole frame for', () => {
  it('numbers the switch of each FX Block', () => {
    const slots = FX_BLOCKS.map((block) => decodeFrame(c.setFxEnabled(block, true)));
    expect(slots).toMatchObject([4, 5, 6, 7, 8].map((slot) => ({ value: { slot } })));
  });

  const decoded = (frame: Uint8Array) => decodeFrame(frame);
  const quiet = { muted: false, volume: 0, timeSignature: 0, note: 0, sound: 0 };

  it('names the Footswitch Slot that holds the Preset', () => {
    expect(decoded(c.selectPreset(7, footswitches))).toMatchObject({ value: { currentSlot: 2 } });
  });

  it('writes the cab settings', () => {
    expect(decoded(c.setCabLevel(0))).toEqual({
      type: 94,
      value: { level: Math.fround(cabLevelToTravel(0)) },
    });
    expect(decoded(c.setCabHighPass(100))).toEqual({
      type: 94,
      value: { highPass: Math.fround(cabFilterToTravel('highPass', 100)) },
    });
    expect(decoded(c.setCabLowPass(5000))).toEqual({
      type: 94,
      value: { lowPass: Math.fround(cabFilterToTravel('lowPass', 5000)) },
    });
  });

  it.each([
    [0, 0],
    [3, 2],
    [9, 5],
  ])('sends mic position %i as %i', (position, wire) => {
    const cab = { libraryIndex: 5, name: 'Cab', mic: 'Ribbon 160', position };
    expect(decoded(c.setCabMic(cab))).toEqual({
      type: 94,
      value: { mic: { index: 5, name: 'Cab', position: wire, mic: 'Ribbon 160' } },
    });
  });

  it('loads a user item into the user field', () => {
    expect(decoded(c.loadCabSlot(1, { source: 'user', index: 0, name: 'My IR' }))).toEqual({
      type: 78,
      value: { slot: 0, user: { index: 0, name: 'My IR' } },
    });
  });

  it('sends the global tempo, and keeps the Metronome volume in range', () => {
    expect(decoded(c.setTempo(100, true, true))).toMatchObject({ value: { global: true } });
    const loud = c.tempoScreen(100, false, { ...quiet, volume: 40 });
    expect(decoded(loud)).toMatchObject({ value: { volume: 9 } });
  });

  it('gives the Metronome fields to the 2.3 tempo frame only', () => {
    const fields = (frame: Uint8Array) => Object.keys((decoded(frame) as { value: object }).value);
    const older = ['screenActive', 'global', 'tempo', 'externalClock'];
    expect(fields(c.setTempo(100, true))).toEqual(older);
    expect(fields(c.tempoScreen(100, false, quiet))).toEqual([
      ...older,
      ...['volume', 'muted', 'timeSignature', 'note', 'sound'],
    ]);
  });

  it('puts a factory cab with its mic into a Cab Slot', () => {
    const mic = { name: 'Ribbon 160', position: 4 };
    const frame = c.loadCabSlot(2, { source: 'factory', index: 1, name: 'Cab', mic });
    expect(decoded(frame)).toEqual({
      type: 78,
      value: { slot: 1, factory: { index: 1, name: 'Cab', position: 3, mic: 'Ribbon 160' } },
    });
  });

  it('keeps knob values in range', () => {
    expect(decoded(c.setAmpKnob('treble', 999))).toMatchObject({
      value: { control: 4, value: 255 },
    });
    const hall = FX_MODELS.find((m) => m.name === 'Hall')!;
    expect(decoded(c.setFxParam('post3', hall, 4, 999))).toMatchObject({
      value: { slot: 4, value: 1 },
    });
    expect(decoded(c.setTempo(999, true))).toMatchObject({ value: { tempo: 300 } });
    expect(decoded(c.tempoScreen(10, true, quiet))).toMatchObject({ value: { tempo: 40 } });
  });
});
