// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Icon = { src: string; sizes: string; type: string; purpose?: string };

const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as {
  icons: Icon[];
};
const chassis = /--chassis:\s*(#[0-9a-f]{6})/.exec(readFileSync('src/ui/tokens.css', 'utf8'))![1]!;

/** Width and height from a PNG's header. */
const pngSize = (file: string) => {
  const png = readFileSync(file);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
};

describe('web manifest', () => {
  // Relative URLs resolve against the manifest, so they follow the base path.
  it('names the app, opens the editor and covers the base path', () => {
    expect(manifest).toMatchObject({
      name: 'LiveCues NanoEditor',
      short_name: 'NanoEditor',
      start_url: 'editor/',
      scope: './',
      display: 'standalone',
      theme_color: chassis,
      background_color: chassis,
    });
  });

  it('lists the 192px, 512px and maskable icons at their real sizes', () => {
    expect(manifest.icons.map(({ sizes, purpose }) => [sizes, purpose ?? 'any'])).toEqual([
      ['192x192', 'any'],
      ['512x512', 'any'],
      ['512x512', 'maskable'],
    ]);
    for (const { src, sizes } of manifest.icons) expect(pngSize(`public/${src}`)).toBe(sizes);
  });
});

describe('app icon', () => {
  it('is the chamfered chassis square with a Signal knob', () => {
    const svg = readFileSync('public/icons/favicon.svg', 'utf8');
    expect(svg).toContain('d="M0 0H416L512 96V512H0Z" fill="#191a17"');
    expect(svg).toContain('stroke="#ff6a1a"');
  });

  it.each([
    ['favicon-32.png', '32x32'],
    ['apple-touch-icon.png', '180x180'],
  ])('exports %s at %s', (file, size) => {
    expect(pngSize(`public/icons/${file}`)).toBe(size);
  });

  it.each(['index.html', 'editor/index.html', 'help/index.html'])(
    'is linked, with the manifest, from %s',
    (page) => {
      const html = readFileSync(page, 'utf8');
      for (const href of [
        '/icons/favicon.svg',
        '/icons/favicon-32.png',
        '/icons/apple-touch-icon.png',
        '/manifest.webmanifest',
      ]) {
        expect(html).toContain(`href="${href}"`);
      }
    },
  );
});
