import { expect, test } from '@playwright/test';

const pages = [
  { path: './', title: 'LiveCues NanoEditor', heading: 'LiveCues NanoEditor' },
  { path: 'editor/', title: 'Editor · LiveCues NanoEditor', heading: 'Editor' },
  { path: 'help/', title: 'Help · LiveCues NanoEditor', heading: 'Help' },
];

test('opens all three pages without leaving the origin', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const external: string[] = [];
  const failures: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol !== 'data:' && url.origin !== origin) external.push(request.url());
  });
  page.on('pageerror', (error) => failures.push(error.message));

  for (const { path, title, heading } of pages) {
    await page.goto(path);
    await expect(page).toHaveTitle(title);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await page.waitForLoadState('networkidle');
  }

  expect(external).toEqual([]);
  expect(failures).toEqual([]);
});

test('leaves the component gallery out of the build', async ({ page }) => {
  await page.goto('editor/?gallery');
  await expect(page.getByRole('heading', { level: 1, name: 'Editor' })).toBeVisible();
});
