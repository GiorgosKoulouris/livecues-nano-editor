import type { Page } from '@playwright/test';

const FACES = [
  '500 1em "IBM Plex Sans"',
  '600 1em "IBM Plex Sans"',
  '700 1em "IBM Plex Sans"',
  '400 1em "IBM Plex Mono"',
  '500 1em "IBM Plex Mono"',
];

/** Loads every self-hosted face, and returns how many faces each request matched. */
export function loadFonts(page: Page): Promise<number[]> {
  return page.evaluate(
    (faces) => Promise.all(faces.map(async (face) => (await document.fonts.load(face)).length)),
    FACES,
  );
}
