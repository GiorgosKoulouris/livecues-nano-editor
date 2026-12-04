// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const TOKENS = 'src/ui/tokens.css';
const read = (file: string) => readFileSync(file, 'utf8');
const sources = ['src', 'index.html', 'editor', 'help']
  .flatMap((root) =>
    root.endsWith('.html')
      ? [root]
      : readdirSync(root, { recursive: true, encoding: 'utf8' }).map((f) => join(root, f)),
  )
  .filter((f) => /\.(css|tsx?|html)$/.test(f) && !/\.test\.tsx?$/.test(f));
const styles = sources.filter((f) => f.endsWith('.css'));
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

const tokens = Object.fromEntries(
  [...stripComments(read(TOKENS)).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map(
    ([, name, hex]) => [name!, hex!.toLowerCase()],
  ),
);

describe('tokens.css', () => {
  // Spec §5, copied exactly.
  it.each(
    Object.entries({
      chassis: '#191a17',
      bar: '#141512',
      display: '#0c0d0b',
      key: '#282a25',
      'key-hover': '#343630',
      edge: '#3a3c34',
      line: '#2d2e29',
      'active-wash': '#22241f',
      legend: '#dcdbcd',
      'legend-dim': '#8d8c80',
      signal: '#ff6a1a',
      'signal-ink': '#1c0b00',
      'led-green': '#79e08a',
      'led-red': '#ff4a3a',
      'warn-amber': '#e0a030',
      'warn-umber': '#5a3d0c',
      'warn-edge': '#8a5d14',
      'warn-cream': '#ffd48a',
    }),
  )('defines --%s as %s', (name, hex) => {
    expect(tokens[name]).toBe(hex);
  });
});

describe('Category tints', () => {
  const tints = Object.entries(tokens).filter(([name]) => name.startsWith('tint-'));

  const linear = (hex: string) =>
    [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
  const luminance = (hex: string) => {
    const [r, g, b] = linear(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
    return (high + 0.05) / (low + 0.05);
  };
  const oklab = (hex: string) => {
    const [r, g, b] = linear(hex);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  };
  const distance = (a: string, b: string) => {
    const other = oklab(b);
    return Math.hypot(...oklab(a).map((v, i) => v - other[i]!));
  };

  it('are 8', () => {
    expect(tints).toHaveLength(8);
  });

  it.each(tints)('%s passes WCAG AA as text on the surfaces it sits on', (_, hex) => {
    for (const surface of ['chassis', 'key', 'key-hover']) {
      expect(contrast(hex, tokens[surface]!)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(tints)('%s stands apart from Signal, the LEDs and the other tints', (name, hex) => {
    for (const state of ['signal', 'led-green', 'led-red', 'warn-amber']) {
      expect(distance(hex, tokens[state]!)).toBeGreaterThanOrEqual(0.09);
    }
    for (const [other, otherHex] of tints) {
      if (other !== name) expect(distance(hex, otherHex)).toBeGreaterThanOrEqual(0.05);
    }
  });
});

describe('design rules', () => {
  it('keeps every hex colour in tokens.css', () => {
    const offenders = sources
      .filter((f) => f !== TOKENS)
      .filter((f) => /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/i.test(read(f)));
    expect(offenders).toEqual([]);
  });

  it('has no gradients or box shadows, and no radius but 0', () => {
    for (const file of styles) {
      const css = stripComments(read(file));
      expect(css, file).not.toMatch(/gradient\(|box-shadow|text-shadow/);
      expect(css, file).not.toMatch(/radius:(?!\s*0\b)/);
    }
  });

  it('glows only through the LED halo', () => {
    const glowing = styles.filter((f) => stripComments(read(f)).includes('drop-shadow('));
    expect(glowing).toEqual(['src/ui/StateChip.module.css']);
  });
});
