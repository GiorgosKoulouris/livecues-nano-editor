/**
 * The editor over the real Web Bluetooth transport, with a fake `navigator.bluetooth`
 * (spec §13).
 */
import type { Page } from '@playwright/test';
import { connect, expect, fakeIn, test } from './support/connectedEditor.ts';
import type { FakeBluetooth } from './support/fakeBluetooth.ts';
import { row } from './support/presets.ts';

const slider = (page: Page, name: 'Gain' | 'Bass') => page.getByRole('slider', { name });
const connectKey = (page: Page) => page.getByRole('button', { name: 'Connect' });
const disconnected = (page: Page) => page.getByText('Disconnected', { exact: true });

async function disconnectFromMenu(page: Page) {
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Disconnect' }).click();
}

test('loads a Preset, edits it and guards the Unsaved Changes', async ({
  connectedEditor: page,
}) => {
  await expect(page.getByText('Connected · fw 2.3.0')).toBeVisible();
  await expect(page.getByText('Demo', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Signal Chain' })).toBeVisible();

  await row(page, /02 Edge of Breakup/).click();
  await expect(row(page, /02 Edge of Breakup/)).toHaveAttribute('aria-current', 'true');
  await slider(page, 'Gain').press('End');
  await expect(row(page, /02 Edge of Breakup Unsaved Changes/)).toContainText('*');

  await row(page, /03 Brit Crunch/).click();
  const guard = page.getByRole('dialog', { name: 'Unsaved Changes' });
  await guard.getByRole('button', { name: 'Discard' }).click();
  await expect(row(page, /03 Brit Crunch/)).toHaveAttribute('aria-current', 'true');
});

test('follows a Preset change on the pedal and acknowledges it', async ({
  connectedEditor: page,
}) => {
  const fake = await fakeIn(page);
  await slider(page, 'Gain').press('End');
  await expect(row(page, /Unsaved Changes/)).toBeVisible();

  await fake.evaluate(({ pedal }) => pedal.pressFootswitch('b1'));

  await expect(page.getByText('Unsaved changes discarded on the pedal')).toBeVisible();
  await expect(row(page, /02 Edge of Breakup/)).toHaveAttribute('aria-current', 'true');
  await expect.poll(() => fake.evaluate(({ pedal }) => pedal.awaitingAck)).toBe(false);
});

test('says so when the chooser is cancelled, and connects on the next try', async ({
  fakeBluetoothPage: page,
}) => {
  await page.goto('editor/');
  const fake = await fakeIn(page);
  const choose = (chooser: FakeBluetooth['chooser']) =>
    fake.evaluate((bluetooth, to) => void (bluetooth.chooser = to), chooser);

  // With no pedal found, Chrome's chooser can only be cancelled.
  for (const chooser of ['cancel', 'none'] as const) {
    await choose(chooser);
    await connectKey(page).click();
    await expect(page.getByRole('alert')).toContainText('No pedal chosen.');
    await expect(disconnected(page)).toBeVisible();
  }

  await choose('pick');
  await connect(page);
});

test('shows a lost link, drops the waiting writes and reconnects', async ({
  connectedEditor: page,
}) => {
  const fake = await fakeIn(page);
  const gain = slider(page, 'Gain');
  const bass = slider(page, 'Bass');
  const gainBefore = await gain.getAttribute('aria-valuetext');
  const bassBefore = await bass.getAttribute('aria-valuetext');
  expect(gainBefore).not.toBe('10.0');
  expect(bassBefore).not.toBe('10.0');

  // The Gain write never completes, so the Bass write waits behind it.
  await fake.evaluate((bluetooth) => bluetooth.stallWrites());
  await gain.press('End');
  await bass.press('End');
  await expect.poll(() => fake.evaluate((bluetooth) => bluetooth.stalledWrites)).toBe(1);
  await fake.evaluate((bluetooth) => bluetooth.drop());

  await expect(disconnected(page)).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('GATT disconnected');

  await connect(page);
  await expect(page.getByText('Connected · fw 2.3.0')).toBeVisible();

  // A new edit gets through. Read afresh, the values are the pedal's own.
  await slider(page, 'Gain').press('PageUp');
  await expect(row(page, /01 Glass Clean Unsaved Changes/)).toContainText('*');
  const gainAfter = await gain.getAttribute('aria-valuetext');
  expect(gainAfter).not.toBe(gainBefore);
  await disconnectFromMenu(page);
  await connect(page);
  await expect(gain).toHaveAttribute('aria-valuetext', gainAfter!);
  // Neither the stalled write nor the one waiting behind it ever reached the pedal.
  await expect(bass).toHaveAttribute('aria-valuetext', bassBefore!);
});

test('asks before the lockup leaves a connected pedal', async ({ connectedEditor: page }) => {
  const lockup = page.getByRole('link', { name: 'LiveCues NanoEditor' });
  const dialog = page.getByRole('dialog', { name: 'Leave the editor?' });
  await lockup.click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(/\/editor\/$/);
  await expect(page.getByText(/^Connected/)).toBeVisible();

  await lockup.click();
  await dialog.getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('link', { name: 'Open Editor' })).toBeVisible();
});
