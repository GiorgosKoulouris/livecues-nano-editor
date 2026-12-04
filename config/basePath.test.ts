import { describe, expect, it } from 'vitest';
import { resolveBasePath } from './basePath';

describe('resolveBasePath', () => {
  it('defaults to the GitHub Pages project path for production', () => {
    expect(resolveBasePath(undefined, true)).toBe('/livecues-nano-editor/');
  });

  it('defaults to the root for dev', () => {
    expect(resolveBasePath(undefined, false)).toBe('/');
  });

  it('uses the configured path in both modes', () => {
    expect(resolveBasePath('/preview/', true)).toBe('/preview/');
    expect(resolveBasePath('/', true)).toBe('/');
    expect(resolveBasePath('/preview/', false)).toBe('/preview/');
  });

  it('adds missing leading and trailing slashes', () => {
    expect(resolveBasePath('a/b', true)).toBe('/a/b/');
  });

  it('treats an empty value as unset', () => {
    expect(resolveBasePath('', true)).toBe('/livecues-nano-editor/');
  });
});
