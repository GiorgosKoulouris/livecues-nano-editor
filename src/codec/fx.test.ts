// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  FX_BLOCKS,
  FX_MODELS,
  fxCategoryIn,
  fxModelById,
  fxModelsFor,
  fxParamReadRequest,
  initialState,
  isParamEnabled,
  layoutOrder,
  next,
  type FxCategory,
} from './index.ts';
import { fromPedal, varintHex } from './testing.fixtures.ts';

const named = (name: string) => FX_MODELS.find((m) => m.name === name)!;
const param = (model: string, name: string) => named(model).params.find((p) => p.name === name)!;

describe('the FX Model catalogue', () => {
  it('has one entry per id and name', () => {
    expect(new Set(FX_MODELS.map((m) => m.id)).size).toBe(FX_MODELS.length);
    expect(new Set(FX_MODELS.map((m) => m.name)).size).toBe(FX_MODELS.length);
  });

  it('uses the ids the notes give', () => {
    expect(fxModelById(27)?.name).toBe('Green 808');
    expect(varintHex(named('Transpose').id)).toBe('D18C01');
    expect(fxModelById(1)).toBeUndefined();
  });

  const allowed: Record<string, FxCategory[]> = {
    pre1: ['Overdrive', 'Utility', 'Wah/Filter', 'Compressor', 'Pitch'],
    pre2: ['Overdrive', 'Utility', 'Wah/Filter', 'Compressor', 'Pitch'],
    post1: ['Utility/EQ', 'Modulation'],
    post2: ['Utility/EQ', 'Delay'],
    post3: ['Utility/EQ', 'Reverb'],
  };
  it.each(FX_BLOCKS)('offers %s only the Categories it allows', (block) => {
    const offered = new Set(fxModelsFor(block).map((m) => fxCategoryIn(m, block)));
    expect([...offered].sort()).toEqual([...allowed[block]!].sort());
  });

  it('offers Doubler in Post FX 1 only', () => {
    expect(named('Doubler').blocks).toEqual(['post1']);
  });

  it('shows every parameter once', () => {
    for (const model of FX_MODELS) {
      expect([...model.displayOrder].sort((a, b) => a - b)).toEqual(model.params.map((_, i) => i));
    }
  });

  it('covers every Parameter once in each grouped Model', () => {
    const grouped = FX_MODELS.filter((m) => m.groups);
    expect(grouped.map((m) => m.name)).toHaveLength(13);
    for (const model of grouped) {
      const all = model.groups!.flatMap((g) => g.params);
      expect([...all].sort((a, b) => a - b)).toEqual(model.params.map((_, i) => i));
      expect(model.groups!.at(-1)!.name).toBe('Output');
    }
  });

  it('lays out an ungrouped Model with Output-type Parameters last', () => {
    const names = (m: string) => layoutOrder(named(m)).map((i) => named(m).params[i]!.name);
    expect(names('Chief BD2')).toEqual(['Gain', 'Tone', 'Volume']);
    expect(names('Hall')[named('Hall').params.length - 1]).toBe('Mix');
  });

  it('lays out a grouped Model group by group, Output last', () => {
    const m = named('Tape Delay');
    expect(layoutOrder(m).map((i) => m.params[i]!.name)).toEqual([
      'Sync',
      'Sync Note',
      'Delay Time',
      'Feedback',
      'Ping Pong',
      'Wow',
      'Flutter',
      'Drive',
      'High Pass',
      'Low Pass',
      'Mix',
    ]);
  });

  it('groups Parametric 3 by band, Output last', () => {
    const m = named('Parametric 3');
    expect(m.groups!.map((g) => g.name)).toEqual(['Band 1', 'Band 2', 'Band 3', 'Output']);
    expect(m.groups![1]!.params.map((i) => m.params[i]!.name)).toEqual([
      '2 Active',
      '2 Type',
      '2 Gain',
      '2 Freq',
      '2 Q',
    ]);
  });

  it('keeps the wire order of PROTOCOL-NOTES §16', () => {
    expect(named('Graphic 9').params.map((p) => p.name)[0]).toBe('HPF');
    for (const [name, mix] of [
      ['Hall', 4],
      ['Room', 4],
      ['Ambience', 4],
      ['Cave', 5],
      ['Modulated', 6],
    ] as const) {
      expect(named(name).params[mix]!.name).toBe('Mix');
      expect(named(name).displayOrder[0]).toBe(mix);
    }
  });
});

describe('sync dependencies', () => {
  const values = (model: string, set: Record<string, number>) =>
    named(model).params.map((p) => set[p.name] ?? 0);
  const enabled = (model: string, name: string, set: Record<string, number>) =>
    isParamEnabled(
      named(model),
      named(model).params.findIndex((p) => p.name === name),
      values(model, set),
    );

  it('swaps Delay Time for Sync Note', () => {
    expect(enabled('Tape Delay', 'Delay Time', { Sync: 0 })).toBe(true);
    expect(enabled('Tape Delay', 'Sync Note', { Sync: 0 })).toBe(false);
    expect(enabled('Tape Delay', 'Delay Time', { Sync: 1 })).toBe(false);
    expect(enabled('Tape Delay', 'Sync Note', { Sync: 1 })).toBe(true);
    expect(enabled('Tape Delay', 'Mix', { Sync: 1 })).toBe(true);
  });

  it('follows the switch of its own side', () => {
    expect(enabled('Dual Delay', 'Delay Time L', { 'Sync L': 1 })).toBe(false);
    expect(enabled('Dual Delay', 'Delay Time R', { 'Sync L': 1 })).toBe(true);
  });

  it('treats a missing value as the first option', () => {
    const model = named('Tape Delay');
    const note = model.params.findIndex((p) => p.name === 'Sync Note');
    expect(isParamEnabled(model, note, [])).toBe(false);
    expect(isParamEnabled(model, 99, [])).toBe(true);
  });
});

/**
 * What the official app showed on NanOS 2.3.0 for a knob travel (PROTOCOL-NOTES §16).
 * `tolerance` is the precision the notes quote.
 */
describe('readings of PROTOCOL-NOTES §16', () => {
  it.each([
    ['Hall', 'Decay', 0.1, 1.19, 0.01],
    ['Hall', 'Pre Delay', 0.18, 6.7, 0.1],
    ['Hall', 'High Pass', 0.26, 103, 1],
    ['Hall', 'Low Pass', 0.34, 2655, 2],
    ['Hall', 'Mix', 0.42, 42, 0.1],
    ['Cave', 'Decay', 0.1, 5.32, 0.01],
    ['Cave', 'Pre Delay', 0.18, 12.4, 0.1],
    ['Cave', 'Damping', 0.26, 26, 0.1],
    ['Cave', 'High Pass', 0.34, 149, 1],
    ['Cave', 'Low Pass', 0.42, 2496, 2],
    ['Modulated', 'Mod Speed', 0.26, 0.62, 0.01],
    ['Modulated', 'Mod Depth', 0.34, 34, 0.1],
    ['Modulated', 'High Pass', 0.42, 204, 1],
    ['Modulated', 'Low Pass', 0.5, 4328, 3],
    ['Room', 'Decay', 0.1, 0.14, 0.01],
    ['Room', 'Pre Delay', 0.18, 5.8, 0.1],
    ['Ambience', 'Pre Delay', 1, 100, 0.1],
    ['Analog Delay', 'High Pass', 0.253, 99, 1],
    ['Analog Delay', 'Low Pass', 0.25, 2490, 3],
    ['Low-High Cut', 'HPF Freq', 0.25, 217, 1],
    ['Low-High Cut', 'LPF Freq', 0.5, 2002, 2],
    ['Parametric 3', '1 Freq', 0.75, 7678, 5],
    ['Dual Reverse Delay', 'Trig Threshold', 0.405, -23.8, 0.1],
    ['Digital Delay (ST)', 'Dyn Depth', 0.443, 15.4, 0.1],
    ['Circular Delay', 'Feedback', 0.318, 30.21, 0.1],
  ])('%s %s at %d', (model, name, travel, shown, tolerance) => {
    const { id, params } = named(model);
    const values = params.map((p) => (p.name === name ? travel : 0));
    const state = [
      fromPedal(2, { fxBypass: new Uint8Array(5), fxModelPre1: id }),
      { sent: fxParamReadRequest('pre1') },
      fromPedal(138, { values }),
    ].reduce(next, initialState());
    const at = params.findIndex((p) => p.name === name);
    const actual = state.loadedPreset!.fxBlocks.pre1.values![at]!;
    expect(Math.abs(actual - shown)).toBeLessThanOrEqual(tolerance);
  });
});

/**
 * Where PROTOCOL-NOTES §16 and DrD85 v1.19 disagree, the catalogue follows v1.19.
 * None of these is checked on a pedal; each is pinned here so a change is deliberate.
 */
describe('where v1.19 and PROTOCOL-NOTES §16 disagree', () => {
  it.each([
    // §16: linear, the app showing 50 % at 0.504
    ['Blossom (ST)', 'E.R. Length', { min: 0, max: 100, skew: 0.4 }],
    // §16: −20…+20 dB, linear
    ['Envelope Filter', 'Level', { min: -60, max: 12, skew: 3.8018 }],
    // §16: 20–20000 Hz, skew 0.3
    ['Graphic 9', 'HPF', { min: 19, max: 500, skew: 0.6 }],
    // §16: 20–20000 Hz, skew 0.61
    ['Circular Delay', 'Low Pass', { min: 170, max: 20000, skew: 0.6 }],
    // §16: 0–100 ms
    ['Room', 'Pre Delay', { min: 0.1, max: 100, skew: 0.6 }],
  ])('%s %s', (model, name, v119) => {
    expect(param(model, name)).toMatchObject(v119);
  });
});
