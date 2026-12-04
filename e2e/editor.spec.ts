import { expect, test, type Page } from '@playwright/test';
import type { DemoDevice } from '../src/demo/device.ts';
import type { Session } from '../src/session/session.ts';
import { expectNoAxeViolations } from './support/axe.ts';
import { loadFonts } from './support/fonts.ts';
import { GALLERY_SERVER } from './support/urls.ts';

/** What the editor puts on `window` in demo mode. */
type DemoWindow = { nanoEditorDemo: { device: DemoDevice; session: Session } };

/** Headless Chromium on Linux has no Web Bluetooth, so each test says which it wants. */
const stubBluetooth = (page: Page, supported: boolean) =>
  page.addInitScript((has) => {
    Object.defineProperty(Navigator.prototype, 'bluetooth', {
      configurable: true,
      get: () => (has ? {} : undefined),
    });
  }, supported);

const presets = (page: Page) => page.getByRole('navigation', { name: 'Presets' });
const row = (page: Page, name: RegExp) => presets(page).getByRole('button', { name });

async function openDemo(page: Page) {
  await stubBluetooth(page, true);
  await page.goto('editor/');
  await page.getByRole('button', { name: 'Try the Demo' }).click();
  await expect(presets(page).getByRole('button')).toHaveCount(64);
  await expect(page.getByRole('list', { name: 'Signal Chain' })).toBeVisible();
}

const turnGain = (page: Page) =>
  page.evaluate(() => {
    const { session } = (window as unknown as DemoWindow).nanoEditorDemo;
    session.perform({ type: 'setAmpKnob', knob: 'gain', raw: 200 });
  });

async function matches(page: Page, name: string) {
  await loadFonts(page);
  await page.mouse.move(0, 0);
  // The version changes with each release.
  await expect(page).toHaveScreenshot(name, { mask: [page.getByTestId('version')] });
  await expectNoAxeViolations(page);
}

test('shows the Connect screen', async ({ page }) => {
  await stubBluetooth(page, true);
  await page.goto('editor/');
  await expect(page.getByRole('button', { name: 'Connect' })).toBeVisible();
  await matches(page, 'connect.png');
});

test('guards Unsaved Changes when loading another Preset', async ({ page }) => {
  await openDemo(page);
  await expect(page.getByText('Connected · fw 2.3.0')).toBeVisible();
  await matches(page, 'connected.png');

  await row(page, /02 Edge of Breakup/).click();
  await expect(row(page, /02 Edge of Breakup/)).toHaveAttribute('aria-current', 'true');
  await turnGain(page);
  await expect(row(page, /02 Edge of Breakup Unsaved Changes/)).toContainText('*');

  await row(page, /03 Brit Crunch/).click();
  const guard = page.getByRole('dialog', { name: 'Unsaved Changes' });
  await expect(guard).toBeVisible();
  await matches(page, 'guard.png');

  await guard.getByRole('button', { name: 'Discard' }).click();
  await expect(row(page, /03 Brit Crunch/)).toHaveAttribute('aria-current', 'true');
});

test('turns Gain, which reaches the Demo Device and marks Unsaved Changes', async ({ page }) => {
  await openDemo(page);
  // What the store holds of the Amp is what the Demo Device last reported.
  const reported = () =>
    page.evaluate(() => {
      const { session } = (window as unknown as DemoWindow).nanoEditorDemo;
      const { loadedPreset, unreportedEdit } = session.store.getState();
      return unreportedEdit ? null : loadedPreset?.amp.gain;
    });

  const gain = page.getByRole('slider', { name: 'Gain' });
  await gain.press('End');

  await expect(row(page, /01 Glass Clean Unsaved Changes/)).toContainText('*');
  await expect.poll(reported).toBe(255);
  await expect(gain).toHaveAttribute('aria-valuetext', '10.0');
});

test('shows the Gate and Capture panels', async ({ page }) => {
  await openDemo(page);
  const chain = page.getByRole('list', { name: 'Signal Chain' });

  await chain.getByRole('button', { name: /^Gate/ }).click();
  await expect(page.getByRole('switch', { name: 'Gate' })).toBeVisible();
  await expectNoAxeViolations(page);

  await chain.getByRole('button', { name: /^Capture/ }).click();
  await expectNoAxeViolations(page);
  await page.getByRole('combobox', { name: 'Capture Slot' }).click();
  await expect(page.getByRole('option')).toHaveCount(25);
  await expectNoAxeViolations(page, { include: '[role="listbox"]' });
});

test('follows a Preset change on the pedal and says what it discarded', async ({ page }) => {
  await openDemo(page);
  await turnGain(page);
  await expect(row(page, /Unsaved Changes/)).toBeVisible();

  await page.evaluate(() => {
    (window as unknown as DemoWindow).nanoEditorDemo.device.pressFootswitch('b1');
  });

  await expect(page.getByText('Unsaved changes discarded on the pedal')).toBeVisible();
  await expect(row(page, /02 Edge of Breakup/)).toHaveAttribute('aria-current', 'true');
});

test('explains an unsupported browser and offers the demo', async ({ page }) => {
  await stubBluetooth(page, false);
  await page.goto('editor/');
  await expect(page.getByText(/Chrome or Edge on desktop/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect' })).toHaveCount(0);
  await expectNoAxeViolations(page);

  await page.getByRole('button', { name: 'Try the Demo' }).click();
  await expect(presets(page).getByRole('button')).toHaveCount(64);
});

test.describe('on an untested firmware', () => {
  // `fw=` works on a dev server only.
  test.use({ baseURL: GALLERY_SERVER });

  test('warns in a dialog', async ({ page }) => {
    await page.goto('editor/?demo&fw=9.9.9');
    await expect(page.getByRole('dialog', { name: 'Untested firmware' })).toBeVisible();
    // The rows and the Signal Chain behind the dialog have to be there before the picture.
    await expect(page.locator('nav li')).toHaveCount(64);
    await expect(page.locator('ol[aria-label="Signal Chain"] li')).toHaveCount(9);
    await matches(page, 'untested-firmware.png');
  });
});
