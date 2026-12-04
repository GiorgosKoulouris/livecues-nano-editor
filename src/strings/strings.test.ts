import { describe, expect, it } from 'vitest';
import { t } from '.';

describe('t', () => {
  it('looks up a user-facing string by key', () => {
    expect(t('app.name')).toBe('LiveCues NanoEditor');
    expect(t('app.tagline')).toBe('An unofficial editor for the Neural DSP Nano Cortex');
  });
});
