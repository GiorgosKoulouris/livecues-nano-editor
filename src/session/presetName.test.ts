// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { presetNameProblems } from './presetName.ts';

const names = ['Glass Clean', 'Edge of Breakup', ''];
const problems = (name: string) => presetNameProblems(name, 0, names);

describe('the Preset name rules', () => {
  it('accepts a good name, and the Preset’s own', () => {
    expect(problems('Fresh Name')).toEqual([]);
    expect(problems('Glass Clean')).toEqual([]);
    expect(problems('GLASS CLEAN')).toEqual([]);
  });

  it('wants at least 4 characters, not counting spaces around them', () => {
    expect(problems('abc')).toEqual(['tooShort']);
    expect(problems('  abc  ')).toEqual(['tooShort']);
    expect(problems('')).toEqual(['tooShort']);
    expect(problems('abcd')).toEqual([]);
    // Four UTF-16 units, two characters.
    expect(problems('🎸🎸')).toEqual(['tooShort']);
  });

  it('wants a name no other Preset has, whatever its case', () => {
    expect(problems('Edge of Breakup')).toEqual(['taken']);
    expect(problems(' edge of breakup ')).toEqual(['taken']);
  });

  it('allows at most 64 bytes in UTF-8', () => {
    expect(problems('a'.repeat(64))).toEqual([]);
    expect(problems('a'.repeat(65))).toEqual(['tooLong']);
    expect(problems('é'.repeat(32))).toEqual([]);
    expect(problems('é'.repeat(33))).toEqual(['tooLong']);
  });

  it('names every rule broken', () => {
    expect(presetNameProblems('abc', 0, ['Glass Clean', 'ABC'])).toEqual(['tooShort', 'taken']);
  });
});
