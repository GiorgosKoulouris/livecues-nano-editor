import { expect, test } from '@playwright/test';
import { loadFonts } from './support/fonts.ts';

test('serves the fonts itself and keeps them with the network off', async ({ page, context }) => {
  const fonts: string[] = [];
  page.on('response', (response) => {
    if (response.url().endsWith('.woff2') && response.ok()) fonts.push(response.url());
  });

  await page.goto('./');
  expect(await loadFonts(page)).toEqual([1, 1, 1, 1, 1]);
  expect(fonts).toHaveLength(5);

  await context.setOffline(true);

  expect(await loadFonts(page)).toEqual([1, 1, 1, 1, 1]);
  // A new face from the same URL has to come out of the browser's cache.
  const statuses = await page.evaluate(
    (urls) =>
      Promise.all(
        urls.map(async (url) => (await new FontFace('probe', `url(${url})`).load()).status),
      ),
    fonts,
  );
  expect(statuses).toEqual(Array(5).fill('loaded'));
});
