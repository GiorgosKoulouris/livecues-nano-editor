import { describe, expect, it } from 'vitest';
import { resolveVersion } from './version';

describe('resolveVersion', () => {
  it('takes the version from the tag, without its "v"', () => {
    expect(resolveVersion('v1.2.3', '0.0.0')).toBe('1.2.3');
    expect(resolveVersion('v2.0.0-rc.1', '0.0.0')).toBe('2.0.0-rc.1');
  });

  it('falls back to the package version without a tag', () => {
    expect(resolveVersion(undefined, '0.4.0')).toBe('0.4.0');
    expect(resolveVersion('', '0.4.0')).toBe('0.4.0');
  });
});
