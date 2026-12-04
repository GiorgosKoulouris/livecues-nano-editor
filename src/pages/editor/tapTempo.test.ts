import { describe, expect, it } from 'vitest';
import { tapTempo } from './tapTempo';

describe('tapTempo', () => {
  it('averages the latest five taps, and starts again after a pause', () => {
    const taps: number[] = [];
    expect(tapTempo(taps, 0)).toBeNull();
    expect(tapTempo(taps, 500)).toBe(120);
    expect(tapTempo(taps, 1100)).toBe(109);
    for (const at of [1500, 1900, 2300, 2700, 3100]) tapTempo(taps, at);
    expect(tapTempo(taps, 3500)).toBe(150);
    expect(tapTempo(taps, 7000)).toBeNull();
  });
});
