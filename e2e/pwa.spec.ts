/** The installable, offline app and its update prompt (spec §2). */
import { chromium, type Page } from '@playwright/test';
import { connect, expect, test } from './support/connectedEditor.ts';
import { loadFonts } from './support/fonts.ts';
import { presets } from './support/presets.ts';
import { serveSite } from './support/site.ts';

let site: Awaited<ReturnType<typeof serveSite>>;
let closed: boolean;

test.beforeEach(async () => {
  site = await serveSite();
  closed = false;
});
test.afterEach(async () => {
  if (!closed) await site.close();
});

/** Waits until the service worker has precached everything and controls the page. */
const installed = (page: Page) =>
  page.waitForFunction(() => navigator.serviceWorker.controller !== null);

const updateReady = (page: Page) => page.getByText('Update ready', { exact: true });
const reloadKey = (page: Page) => page.getByRole('button', { name: 'Reload' });

/** Marks the document, so that a reload shows. */
const mark = (page: Page) => page.evaluate(() => void Object.assign(window, { marked: true }));
const marked = (page: Page) => page.evaluate(() => 'marked' in window);

/** Publishes a new version and has the browser look for it, as a later visit would. */
async function release(page: Page) {
  site.publish();
  await page.evaluate(async () => void (await navigator.serviceWorker.ready).update());
  await expect(updateReady(page)).toBeVisible();
}

// Playwright reads a test's fixtures from this pattern, here none.
// eslint-disable-next-line no-empty-pattern
test('can be installed', async ({}, testInfo) => {
  // Not the default context, which is private and so never installable.
  const context = await chromium.launchPersistentContext(testInfo.outputPath('profile'));
  try {
    const page = await context.newPage();
    await page.goto(site.url);
    await installed(page);
    const devtools = await context.newCDPSession(page);
    const manifest = await devtools.send('Page.getAppManifest');
    expect(manifest.url).toBe(`${site.url}manifest.webmanifest`);
    expect(manifest.errors).toEqual([]);
    const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors');
    expect(installabilityErrors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('loads all three pages offline after the first visit', async ({ page, context }) => {
  await page.goto(site.url);
  await installed(page);
  await site.close();
  closed = true;
  await context.setOffline(true);

  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('requestfailed', (request) => failures.push(request.url()));
  page.on('response', (response) => {
    if (response.status() >= 400) failures.push(response.url());
  });

  for (const [path, heading] of [
    ['', 'LiveCues NanoEditor'],
    ['editor/', 'Editor'],
    ['help/', 'Help'],
  ] as const) {
    await page.goto(site.url + path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await loadFonts(page);
  }
  // Typed without its slash, as GitHub Pages would redirect it.
  await page.goto(`${site.url}help`);
  await expect(page).toHaveURL(`${site.url}help/`);
  await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible();
  // The Demo Device's data is there too.
  await page.goto(`${site.url}editor/?demo`);
  await expect(presets(page).getByRole('listitem')).toHaveCount(64);
  const notices = await page.evaluate(
    async (url) => (await fetch(url)).status,
    `${site.url}THIRD_PARTY_NOTICES.md`,
  );
  expect(notices).toBe(200);
  expect(failures).toEqual([]);
});

test('offers a new version and reloads only when asked', async ({ page }) => {
  await page.goto(`${site.url}help/`);
  await installed(page);
  await expect(updateReady(page)).toHaveCount(0);
  await mark(page);

  await release(page);
  expect(await marked(page)).toBe(true);

  await reloadKey(page).click();
  await expect.poll(() => marked(page).catch(() => true)).toBe(false);
  await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible();
  await expect(updateReady(page)).toHaveCount(0);
});

test('confirms before a reload drops the connected pedal', async ({ fakeBluetoothPage: page }) => {
  await page.goto(`${site.url}editor/`);
  await installed(page);
  await connect(page);
  await mark(page);
  await release(page);

  await reloadKey(page).click();
  const dialog = page.getByRole('dialog', { name: 'Reload to update?' });
  await expect(dialog).toContainText(
    'Reloading disconnects your Nano Cortex. Unsaved changes stay on the pedal.',
  );
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(await marked(page)).toBe(true);

  await reloadKey(page).click();
  await dialog.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByRole('button', { name: 'Connect' })).toBeVisible();
  expect(await marked(page)).toBe(false);
});
