import { describe, expect, it } from 'vitest';
import {
  bigStep,
  clamp,
  formatValue,
  entryText,
  parseEntry,
  positionToValue,
  snap,
  valueToPosition,
  type KnobScale,
} from './knobValue';

const volume: KnobScale = { min: -24, max: 12, step: 0.5 };
// A logarithmic curve: raw 0 to 100 is 20 Hz to 2000 Hz.
const highPass: KnobScale = {
  min: 0,
  max: 100,
  step: 1,
  mapping: {
    toDisplay: (raw) => 20 * 100 ** (raw / 100),
    fromDisplay: (hz) => 50 * Math.log10(hz / 20),
  },
};

describe('clamp', () => {
  it('keeps a value within the range', () => {
    expect(clamp(-30, volume)).toBe(-24);
    expect(clamp(30, volume)).toBe(12);
    expect(clamp(3.3, volume)).toBe(3.3);
  });
});

describe('snap', () => {
  it('rounds to the nearest step, counted from the minimum', () => {
    expect(snap(3.3, volume)).toBe(3.5);
    expect(snap(3.2, volume)).toBe(3);
    expect(snap(6, { min: 1, max: 11, step: 4 })).toBe(5);
  });

  it('leaves no floating point residue', () => {
    expect(snap(0.3, { min: 0, max: 1, step: 0.1 })).toBe(0.3);
    expect(snap(0.123456, { min: 0, max: 1, step: 0.001 })).toBe(0.123);
  });

  it('clamps, and reaches a maximum that is off the step grid', () => {
    expect(snap(99, volume)).toBe(12);
    expect(snap(-99, volume)).toBe(-24);
    expect(snap(10, { min: 0, max: 10, step: 4 })).toBe(10);
    expect(snap(9.9, { min: 0, max: 10, step: 4 })).toBe(8);
  });
});

describe('knob travel', () => {
  it('runs from 0 at the minimum to 1 at the maximum', () => {
    expect(valueToPosition(-24, volume)).toBe(0);
    expect(valueToPosition(-6, volume)).toBe(0.5);
    expect(valueToPosition(40, volume)).toBe(1);
  });

  it('turns a position back into a snapped value', () => {
    expect(positionToValue(0.5, volume)).toBe(-6);
    expect(positionToValue(0.501, volume)).toBe(-6);
    expect(positionToValue(2, volume)).toBe(12);
  });
});

describe('bigStep', () => {
  it('is a tenth of the range in whole steps, and at least one step', () => {
    expect(bigStep(volume)).toBe(3.5);
    expect(bigStep({ min: 0, max: 100, step: 1 })).toBe(10);
    expect(bigStep({ min: 1, max: 6, step: 1 })).toBe(1);
  });
});

describe('formatValue', () => {
  it('shows as many decimals as the step has', () => {
    expect(formatValue(-6, volume)).toBe('-6.0');
    expect(formatValue(40, { min: 0, max: 100, step: 1 })).toBe('40');
  });

  it('gives the formatter the value in display units', () => {
    expect(formatValue(50, highPass, (hz) => `${hz.toFixed(0)} Hz`)).toBe('200 Hz');
  });

  it('shows a mapped value to at most two decimals without a formatter', () => {
    expect(formatValue(25, highPass)).toBe('63.25');
  });
});

describe('entryText', () => {
  it('is the bare value in display units, to at most four decimals', () => {
    expect(entryText(-6, volume)).toBe('-6');
    expect(entryText(25, highPass)).toBe('63.2456');
  });
});

describe('parseEntry', () => {
  it('reads a number, with or without its unit', () => {
    expect(parseEntry('-12', volume)).toBe(-12);
    expect(parseEntry(' +3.5 dB ', volume)).toBe(3.5);
    expect(parseEntry('-1,5', volume)).toBe(-1.5);
  });

  it('tells a thousands separator from a decimal comma', () => {
    expect(parseEntry('1,000 Hz', highPass)).toBe(85);
    expect(parseEntry('0,125', { min: 0, max: 1, step: 0.001 })).toBe(0.125);
  });

  it('snaps and clamps what was typed', () => {
    expect(parseEntry('3.3', volume)).toBe(3.5);
    expect(parseEntry('100', volume)).toBe(12);
  });

  it('reads display units, and k as a thousand', () => {
    expect(parseEntry('200 Hz', highPass)).toBe(50);
    expect(parseEntry('2 kHz', highPass)).toBe(100);
  });

  it('keeps a value out of the mapping’s domain at the end of the range', () => {
    expect(parseEntry('0', highPass)).toBe(0);
  });

  it('rejects text that is not a value', () => {
    expect(parseEntry('', volume)).toBeNull();
    expect(parseEntry('loud', volume)).toBeNull();
    expect(parseEntry('-5', highPass)).toBeNull();
  });
});

describe('a skewed scale', () => {
  const skewed = { min: 0, max: 100, step: 1, skew: 0.5 };
  it('bends the travel', () => {
    expect(valueToPosition(25, skewed)).toBe(0.5);
    expect(positionToValue(0.5, skewed)).toBe(25);
  });
  it('has no travel without a range', () => {
    expect(valueToPosition(0, { min: 0, max: 0, step: 1 })).toBe(0);
  });
});
