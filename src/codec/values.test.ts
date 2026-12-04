// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as v from './values.ts';
import { parseFirmware, uses23Encodings } from './firmware.ts';

describe('firmware', () => {
  it.each([
    ['2.2.1', false],
    ['2.2.1+06d34443', false],
    ['2.3.0+05c36621', true],
    ['v2.3', true],
    ['3.0.0', true],
    ['1.9.0', false],
    ['', false],
  ])('%s', (version, newer) => {
    expect(uses23Encodings(version)).toBe(newer);
  });

  it('parses a version', () => {
    expect(parseFirmware('v2.3')).toEqual([2, 3, 0]);
    expect(parseFirmware('beta')).toBeNull();
  });
});

describe('Capture Volume', () => {
  it.each([
    [-24, 0],
    [-3, 112],
    [0, 128],
    [12, 255],
    [-99, 0],
    [99, 255],
  ])('%d dB is raw %i', (db, raw) => {
    expect(v.captureDbToRaw(db)).toBe(raw);
  });

  it('turns every raw value back into itself', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 255 }), (raw) => {
        expect(v.captureDbToRaw(v.captureRawToDb(raw))).toBe(raw);
      }),
    );
  });
});

describe('gate reduction', () => {
  it('differs between the firmwares', () => {
    expect(v.gatePercentToRaw(70, '2.2.1')).toBe(178);
    expect(v.gatePercentToRaw(70, '2.3.0')).toBe(179);
    // DrD85's measurements on 2.3.0
    expect(v.gateStateToPercent(0.2118, '2.3.0')).toBe(21);
    expect(v.gateStateToPercent(0.502, '2.3.0')).toBe(50);
  });

  it('knows what is no percentage', () => {
    // The phone app sent 53 on 2.2.1 (trace §2.12).
    expect(v.gateRawToPercent(53, '2.2.1')).toBeNull();
    expect(v.gateStateToPercent(undefined, '2.2.1')).toBeNull();
    expect(v.gateStateToPercent(undefined, '2.3.0')).toBe(0);
  });
});

describe('amp', () => {
  it('is raw 0–255', () => {
    expect([-1, 12.4, 300].map(v.ampRaw)).toEqual([0, 12, 255]);
  });
});

describe('cab settings', () => {
  it('follows the level curve of PROTOCOL-NOTES §16', () => {
    expect(v.cabLevelToTravel(-96)).toBe(0);
    expect(v.cabLevelToTravel(0)).toBeCloseTo(0.66212219, 8);
    expect(v.cabLevelToTravel(12)).toBeCloseTo(1, 8);
    expect(v.cabTravelToLevel(v.cabLevelToTravel(-7.5))).toBeCloseTo(-7.5, 8);
    expect(v.cabTravelToLevel(v.cabLevelToTravel(6))).toBeCloseTo(6, 8);
  });

  it.each(['highPass', 'lowPass'] as const)('turns a %s back into itself', (filter) => {
    const { min, max } = v.CAB_RANGES[filter];
    fc.assert(
      fc.property(fc.integer({ min, max }), (hz) => {
        expect(v.cabTravelToFilter(filter, v.cabFilterToTravel(filter, hz))).toBe(hz);
      }),
    );
  });
});

describe('tempo', () => {
  it('has a range for each firmware', () => {
    expect(v.tempoRange('2.2.1')).toEqual({ min: 30, max: 300 });
    expect(v.tempoRange('2.3.0')).toEqual({ min: 40, max: 240 });
    expect(v.TIME_SIGNATURES).toHaveLength(21);
  });
});
