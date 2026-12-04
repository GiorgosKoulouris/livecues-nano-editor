// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as codec from './index.ts';
import {
  CodecError,
  FX_BLOCKS,
  FX_MODELS,
  fxModelById,
  fxParamReadRequest,
  initialState,
  knobScaleFor,
  next,
  setFxEnabled,
  setFxParam,
  setGateReduction,
  type FxBlock,
  type NanoCortexState,
} from './index.ts';
import { RECORDED_DUMPS, RECORDED_FRAMES, RECORDED_WRITES } from './recorded.fixtures.ts';
import { fromPedal, recorded, sentValue, unbase64, unhex } from './testing.fixtures.ts';

type Input = Parameters<typeof next>[1];
const run = (state: NanoCortexState, ...inputs: Input[]) => inputs.reduce(next, state);
const dump = (name: keyof typeof RECORDED_DUMPS) =>
  recorded(RECORDED_DUMPS[name].type, unbase64(RECORDED_DUMPS[name].base64));
const loaded = (state: NanoCortexState) => state.loadedPreset!;
const block = (state: NanoCortexState, name: FxBlock) => loaded(state).fxBlocks[name];

/** Pre FX 1 holds Green 808 and is on; every other FX Block is off. */
const green = run(initialState(), dump('lastDump'));
const read = { sent: unhex(RECORDED_WRITES['Pre FX 1 param refresh']) };
/** The recorded read response: travel 1, 0.5, 0.5. */
const response = {
  received: RECORDED_FRAMES.filter((hex) => hex.endsWith(' 8A 00 00 00')).map((hex) =>
    unhex(hex).slice(2),
  )[0]!,
};
const filled = run(green, read, response);

describe('state dumps', () => {
  it('starts with nothing', () => {
    expect(initialState()).toMatchObject({ firmware: null, loadedPreset: null });
  });

  it('reads the metadata dump', () => {
    const state = run(initialState(), dump('metadataDump'));
    expect(state.firmware).toBe('2.2.1');
    const preset = loaded(state);
    expect(preset.index).toBe(13);
    expect(preset.gate).toEqual({ enabled: true, reduction: null });
    expect(preset.capture).toMatchObject({ bank: 3, slot: 12, name: 'Brit 2555 Rhy 12' });
    expect(preset.capture.volumeDb).toBeCloseTo(-0.19, 2);
    expect(preset.amp).toEqual({ gain: 126, level: 129, bass: 127, mid: 127, treble: 127 });
    expect(preset.cabIr).toEqual({
      slot: 'library',
      enabled: true,
      name: "412 Brit TV GB75Hz '69",
    });
    expect(FX_BLOCKS.map((b) => [preset.fxBlocks[b].model, preset.fxBlocks[b].enabled])).toEqual([
      [18001, false],
      [27, false],
      [7027, true],
      [6010, true],
      [8011, true],
    ]);
    expect(fxModelById(preset.fxBlocks.pre1.model)?.name).toBe('Transpose');
    expect(FX_BLOCKS.every((b) => preset.fxBlocks[b].values === null)).toBe(true);
    expect(preset.tempo).toEqual({ bpm: 120, global: false });
    expect(preset.unsavedChanges).toBe(false);
  });

  it('reads the dump after a Save', () => {
    const preset = loaded(run(initialState(), dump('dumpAfterSave')));
    expect(preset.gate).toEqual({ enabled: false, reduction: null });
    expect(preset.capture).toMatchObject({ bank: 1, slot: null, name: null, volumeDb: -3 });
    expect(preset.cabIr).toEqual({ slot: null, enabled: false, name: null });
    expect(preset.fxBlocks.pre1).toEqual({ model: 27, enabled: true, values: null });
  });

  it('reads the last dump', () => {
    const preset = loaded(green);
    expect(preset.gate).toEqual({ enabled: true, reduction: 70 });
    expect(preset.capture).toMatchObject({ bank: 5, slot: 25, name: 'Anima Fuzz 8' });
    expect(preset.cabIr.slot).toBe(3);
    expect(preset.unsavedChanges).toBe(true);
  });

  it.each([
    ['2.2.1', 178 / 255],
    ['2.3.0', 179 / 255],
  ])('decodes Gate reduction on firmware %s', (firmware, gateReduction) => {
    const state = run(initialState(), fromPedal(2, { firmware, gateReduction }));
    expect(loaded(state).gate.reduction).toBe(70);
  });

  it('uses the firmware of the DeviceInfo reply when the dump names none', () => {
    const state = run(
      initialState(),
      fromPedal(47, { firmware: '2.3.0' }),
      fromPedal(2, { gateReduction: 0.5 }),
    );
    expect(state.firmware).toBe('2.3.0');
    expect(loaded(state).gate.reduction).toBe(50);
  });

  it('keeps the values of an FX Block across a dump that agrees with it', () => {
    expect(block(run(filled, dump('lastDump')), 'pre1').values).not.toBeNull();
    expect(block(run(filled, dump('metadataDump')), 'pre2').values).toBeNull();
  });
});

describe('reading FX parameters', () => {
  it('fills the FX Block whose request is queued', () => {
    expect(block(filled, 'pre1').values).toEqual([10, 5, 5]);
  });

  it('ignores a response with no request queued', () => {
    expect(run(green, response)).toBe(green);
  });

  it('matches responses in the order of the requests', () => {
    const both = run(green, fromPedal(31, { event: 1, slot: 5 }));
    const state = run(both, read, { sent: fxParamReadRequest('pre2') }, response);
    expect(block(state, 'pre1').values).not.toBeNull();
    expect(block(state, 'pre2').values).toBeNull();
    expect(block(run(state, response), 'pre2').values).toEqual([10, 5, 5]);
  });

  it('has no values for an FX Block that is off', () => {
    const off = run(filled, fromPedal(31, { event: 1, slot: 4, bypassed: true }));
    expect(block(off, 'pre1')).toEqual({ model: 27, enabled: false, values: null });
    expect(block(run(off, fromPedal(31, { event: 1, slot: 4 })), 'pre1').values).toBeNull();
    expect(
      block(
        run(green, read, fromPedal(31, { event: 1, slot: 4, bypassed: true }), response),
        'pre1',
      ).values,
    ).toBeNull();
  });

  it('has no values once the Model changes, and drops the reply to the earlier read', () => {
    const changed = run(filled, fromPedal(136, { model: 13 }));
    expect(block(changed, 'pre1')).toEqual({ model: 13, enabled: true, values: null });
    const late = run(
      green,
      read,
      fromPedal(136, { model: 13 }),
      fromPedal(136, { model: 27 }),
      response,
    );
    expect(block(late, 'pre1').values).toBeNull();
    expect(block(run(late, read, response), 'pre1').values).toEqual([10, 5, 5]);
  });

  it('drops a response with the wrong number of values', () => {
    const state = run(green, read, fromPedal(138, { values: [1] }));
    expect(block(state, 'pre1').values).toBeNull();
  });

  it('drops the Loaded Preset until the next dump when the pedal changes Preset', () => {
    const change = fromPedal(29, { event: 1, presetIndex: 3 });
    const state = run(filled, change);
    expect(state.loadedPreset).toBeNull();
    expect(block(run(state, dump('lastDump')), 'pre1').values).toBeNull();
    // A read from before the change answers for the Preset before.
    expect(block(run(green, read, change, dump('lastDump'), response), 'pre1').values).toBeNull();
    // Preset 1 is index 0, which the pedal leaves out.
    expect(run(filled, fromPedal(29, { event: 1 })).loadedPreset).toBeNull();
  });

  it('keeps the Loaded Preset when only the Footswitch Slots change', () => {
    expect(run(filled, fromPedal(29, { event: 1, presetIndex: -1 }))).toBe(filled);
  });
});

describe('live reports', () => {
  it('ignores them before the first state dump', () => {
    const state = run(initialState(), read, fromPedal(115, { event: 1, dirty: true }), response);
    expect(state.loadedPreset).toBeNull();
  });

  it.each([
    [0, 'gain'],
    [1, 'level'],
    [2, 'bass'],
    [3, 'mid'],
    [4, 'treble'],
  ] as const)('follows Amp knob %i', (control, name) => {
    const state = run(green, fromPedal(26, { event: 1, control, value: 33, report: 1 }));
    expect(loaded(state).amp[name]).toBe(33);
  });

  it('follows Capture Volume and the Gate', () => {
    const state = run(
      green,
      fromPedal(26, { event: 1, control: 10, report: 1 }),
      fromPedal(26, { event: 1, control: 11, value: 128, report: 1 }),
      fromPedal(31, { event: 1, slot: 9, bypassed: true }),
    );
    expect(loaded(state).capture.volumeDb).toBe(-24);
    expect(loaded(state).gate).toEqual({ enabled: false, reduction: 20 });
  });

  it('turns Gate writes back into their percentage on both firmwares', () => {
    for (const firmware of ['2.2.1', '2.3.0']) {
      const start = run(initialState(), fromPedal(2, { firmware }));
      for (let percent = 0; percent <= 100; percent++) {
        const value = sentValue(26, setGateReduction(percent, firmware)).value;
        const state = run(start, fromPedal(26, { control: 11, value, report: 1 }));
        expect(loaded(state).gate.reduction).toBe(percent);
      }
    }
  });

  it('follows the Capture and Cab Slot selectors', () => {
    const select = (selector: number, value?: number) => fromPedal(28, { selector, value });
    expect(loaded(run(green, select(1, 2))).capture).toMatchObject({ slot: 22, name: null });
    expect(loaded(run(green, select(0, 2))).capture).toMatchObject({ bank: 2, slot: 10 });
    const bypassed = run(green, select(1));
    expect(loaded(bypassed).capture.slot).toBeNull();
    expect(loaded(run(bypassed, select(0, 2), select(1, 1))).capture.slot).toBe(6);
    expect(loaded(run(green, select(3, 4))).cabIr).toEqual({ slot: 4, enabled: true, name: null });
    expect(loaded(run(green, select(3))).cabIr).toEqual({ slot: null, enabled: false, name: null });
  });

  it('follows Tempo and Unsaved Changes', () => {
    const state = run(
      green,
      fromPedal(145, { event: 1, screenActive: true, global: true, tempo: 93 }),
      fromPedal(115, { event: 1 }),
    );
    expect(loaded(state).tempo).toEqual({ bpm: 93, global: true });
    expect(loaded(state).unsavedChanges).toBe(false);
  });

  it('follows an FX parameter', () => {
    const state = run(filled, fromPedal(99, { event: 1, param: 1, value: 255 }));
    expect(block(state, 'pre1').values).toEqual([10, 10, 5]);
    expect(run(green, fromPedal(99, { event: 1, value: 255 }))).toEqual(green);
  });

  it('does not change the Loaded Preset for a sent write', () => {
    const state = run(filled, { sent: setFxEnabled('pre1', false) });
    expect(state).toBe(filled);
  });

  it('leaves the state alone for a message it does not use', () => {
    expect(run(green, recorded(152, new Uint8Array()))).toBe(green);
    expect(run(green, fromPedal(31, { event: 1 }))).toBe(green);
  });

  it('throws CodecError on a malformed frame', () => {
    expect(() => next(green, { received: new Uint8Array([1]) })).toThrow(CodecError);
    expect(() => next(green, recorded(2, new Uint8Array([0x08])))).toThrow(CodecError);
    expect(() => next(green, { sent: new Uint8Array([1]) })).toThrow(CodecError);
  });
});

describe('FX parameter values', () => {
  /** A Loaded Preset whose Pre FX 1 holds the Model, read once. */
  function holding(id: number, count: number) {
    return run(
      initialState(),
      fromPedal(2, { fxBypass: new Uint8Array(5), fxModelPre1: id }),
      read,
      fromPedal(138, { values: Array<number>(count).fill(0) }),
    );
  }

  it.each(FX_MODELS)('survive a write and the report of it: $name', (model) => {
    const start = holding(model.id, model.params.length);
    model.params.forEach((param, index) => {
      const { min, max, step } = knobScaleFor(param);
      const count = Math.floor((max - min) / step + 1e-6);
      const roundTrip = (i: number) => {
        const wanted = Number((min + i * step).toFixed(4));
        const travel = sentValue(99, setFxParam('pre1', model, index, wanted)).value!;
        const report = fromPedal(99, { param: index, value: Math.fround(travel * 255) });
        expect(block(next(start, report), 'pre1').values![index]).toBe(wanted);
      };
      fc.assert(fc.property(fc.integer({ min: 0, max: count }), roundTrip), {
        numRuns: 20,
        examples: [[0], [1], [count]],
      });
    });
  });

  it('snaps a value to its step', () => {
    const model = fxModelById(27)!;
    expect(sentValue(99, setFxParam('pre1', model, 0, 5.04)).value).toBe(0.5);
  });

  it('rejects a parameter the Model does not have', () => {
    expect(() => setFxParam('pre1', fxModelById(27)!, 9, 0)).toThrow(CodecError);
  });
});

describe('the interface', () => {
  it('keeps the layers inside', () => {
    for (const name of ['SCHEMAS', 'buildFrame', 'parseFields', 'decodeFrame', 'range', 'model']) {
      expect(codec).not.toHaveProperty(name);
    }
  });
});
