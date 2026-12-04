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

/** `wayIn` is false where the screen is too narrow for a way into the editor. */
async function matches(page: Page, name: string, { wayIn = true } = {}) {
  await loadFonts(page);
  // The page may scroll, but the way in is on the first screen.
  if (wayIn) {
    const key = page.getByRole('link', { name: /^(Open Editor|Try the Demo)$/ }).first();
    await expect(key).toBeInViewport({ ratio: 1 });
  }
  // The version changes with each release.
  await expect(page).toHaveScreenshot(name, {
    fullPage: true,
    mask: [page.getByTestId('version')],
  });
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

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('asks for a computer, even with Web Bluetooth', async ({ page, baseURL }) => {
    await stubBluetooth(page, true);
    await page.goto('./');
    await expect(page.getByText(/Open this page on a computer/)).toBeVisible();
    await expect(page.getByText(baseURL!, { exact: true })).toBeVisible();
    await expect(link(page, 'Open Editor')).toHaveCount(0);
    await expect(link(page, 'Try the Demo')).toHaveCount(0);
    // Nothing to scroll sideways to.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await matches(page, 'narrow.png', { wayIn: false });
  });
});

test('follows the width across the narrowest the editor shows at', async ({ page }) => {
  await stubBluetooth(page, true);
  await page.setViewportSize({ width: 1147, height: 800 });
  await page.goto('./');
  await expect(page.getByText(/Open this page on a computer/)).toBeVisible();
  await expect(link(page, 'Open Editor')).toHaveCount(0);
  // Marks the document, so that a reload would show.
  await page.evaluate(() => void Object.assign(window, { marked: true }));

  await page.setViewportSize({ width: 1148, height: 800 });
  await expect(link(page, 'Open Editor')).toBeVisible();
  await expect(page.getByText(/Open this page on a computer/)).toHaveCount(0);

  await page.setViewportSize({ width: 1147, height: 800 });
  await expect(link(page, 'Open Editor')).toHaveCount(0);
  expect(await page.evaluate(() => 'marked' in window)).toBe(true);
});

test('takes the narrowest width at which the whole Signal Chain shows', async ({ page }) => {
  await page.setViewportSize({ width: 1148, height: 800 });
  await page.goto('editor/?demo');
  const chain = page.getByRole('list', { name: 'Signal Chain' });
  await expect(chain).toBeVisible();
  await loadFonts(page);
  const overflow = () => chain.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1147, height: 800 });
  expect(await overflow()).toBeGreaterThan(0);
});

test('says what you need and to back up, with the keys on the first screen', async ({ page }) => {
  await stubBluetooth(page, true);
  await page.goto('./');
  await loadFonts(page);
  await expect(page.getByRole('list', { name: 'Prerequisites' })).toBeVisible();
  await expect(page.getByText('Back up your presets in Cortex Cloud first.')).toBeVisible();
  await expect(link(page, 'Open Editor')).toBeInViewport({ ratio: 1 });
  await expect(link(page, 'Try the Demo')).toBeInViewport({ ratio: 1 });
});

for (const [situation, width, bluetooth] of [
  ['ready', 1280, true],
  ['unsupported', 1280, false],
  ['narrow', 390, true],
] as const) {
  test(`links to Help by the start and in the footer when ${situation}`, async ({ page }) => {
    await stubBluetooth(page, bluetooth);
    await page.setViewportSize({ width, height: 800 });
    await page.goto('./');
    const help = link(page, 'Help');
    await expect(help).toHaveCount(2);
    await expect(page.locator('footer').getByRole('link', { name: 'Help' })).toBeVisible();
    await help.first().click();
    await expect(page.getByRole('heading', { name: 'Help', level: 1 })).toBeVisible();
  });
}

test('leads to what Help says on Experimental Actions', async ({ page }) => {
  await page.goto('./');
  await link(page, 'About Experimental Actions').click();
  await expect(page.getByRole('heading', { name: 'Experimental Actions' })).toBeInViewport();
});

test('serves the third-party notices it links to', async ({ page, request }) => {
  await page.goto('./');
  const href = await link(page, 'Third-party notices').getAttribute('href');
  const response = await request.get(href!);
  expect(await response.text()).toContain('# Third-party notices');
});

test('rings text links outside their letters, and keys inside their face', async ({ page }) => {
  await stubBluetooth(page, true);
  await page.goto('./');
  const offset = async (name: string) => {
    // Focus by keyboard, which is what draws the ring.
    const target = link(page, name);
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Tab');
      if (await target.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(target).toBeFocused();
    return target.evaluate((el) => getComputedStyle(el).outlineOffset);
  };
  expect(await offset('Open Editor')).toBe('-4px');
  expect(await offset('About Experimental Actions')).toBe('2px');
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
  const lightCues = link(page, 'LightCues (opens in a new tab)');
  await lightCues.hover();
  await page.waitForLoadState('networkidle');
  expect(external).toEqual([]);

  const href = await lightCues.getAttribute('href');
  const opened = page.waitForEvent('popup');
  await lightCues.click();
  await expect(await opened).toHaveTitle('Elsewhere');
  expect(external).toEqual([href]);
});
