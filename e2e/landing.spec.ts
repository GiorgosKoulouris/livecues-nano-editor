import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations } from './support/axe.ts';
import { loadFonts } from './support/fonts.ts';

test.use({ viewport: { width: 1280, height: 800 } });

/** Headless Chromium on Linux has no Web Bluetooth, so each test says which it wants. */
const stubBluetooth = (page: Page, supported: boolean) =>
  page.addInitScript((has) => {
    Object.defineProperty(Navigator.prototype, 'bluetooth', {
      configurable: true,
      get: () => (has ? {} : undefined),
    });
  }, supported);

const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true });

async function matches(page: Page, name: string) {
  await loadFonts(page);
  // One screen: nothing to scroll to.
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(800);
  // The version changes with each release.
  await expect(page).toHaveScreenshot(name, { mask: [page.getByTestId('version')] });
  await expectNoAxeViolations(page);
}

test('offers the editor where there is Web Bluetooth', async ({ page }) => {
  await stubBluetooth(page, true);
  await page.goto('./');
  await expect(link(page, 'Open Editor')).toBeVisible();
  await matches(page, 'supported.png');

  await link(page, 'Open Editor').click();
  await expect(page.getByRole('button', { name: 'Connect' })).toBeVisible();
});

test('explains itself without Web Bluetooth and still offers the Demo', async ({ page }) => {
  await stubBluetooth(page, false);
  await page.goto('./');
  await expect(page.getByText(/Chrome or Edge on a desktop computer/)).toBeVisible();
  await expect(link(page, 'Open Editor')).toHaveCount(0);
  await matches(page, 'unsupported.png');

  await link(page, 'Try the Demo').click();
  await expect(page.getByRole('list', { name: 'Signal Chain' })).toBeVisible();
});

test('serves the third-party notices it links to', async ({ page, request }) => {
  await page.goto('./');
  const href = await link(page, 'Third-party notices').getAttribute('href');
  const response = await request.get(href!);
  expect(await response.text()).toContain('# Third-party notices');
});

test('makes no external request until a link is clicked', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const external: string[] = [];
  // Answers for the other sites, so the test needs no network.
  await context.route(
    (url) => url.origin !== origin,
    (route) => {
      external.push(route.request().url());
      return route.fulfill({ contentType: 'text/html', body: '<title>Elsewhere</title>' });
    },
  );

  await page.goto('./');
  await link(page, 'LightCues').hover();
  await page.waitForLoadState('networkidle');
  expect(external).toEqual([]);

  const href = await link(page, 'LightCues').getAttribute('href');
  const opened = page.waitForEvent('popup');
  await link(page, 'LightCues').click();
  await expect(await opened).toHaveTitle('Elsewhere');
  expect(external).toEqual([href]);
});
