/**
 * Playwright fixtures with the fake Web Bluetooth of `fakeBluetooth.ts` in the page.
 */
import { fileURLToPath } from 'node:url';
import { test as base, expect, type Page } from '@playwright/test';
import { build } from 'vite';
import type { FakeBluetooth } from './fakeBluetooth.ts';
import { presets } from './presets.ts';

export { expect };

/** The fake in the page, for as long as the page is not reloaded. */
export const fakeIn = (page: Page) =>
  page.evaluateHandle(
    () => (window as unknown as { nanoEditorFakeBluetooth: FakeBluetooth }).nanoEditorFakeBluetooth,
  );

/** Clicks Connect, which leads through the real transport, and waits for the Preset names. */
export async function connect(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(presets(page).getByRole('listitem')).toHaveCount(64);
}

/** The fake and the Demo Device behind it as one script; written nowhere. */
async function bundle(): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    publicDir: false,
    build: {
      write: false,
      minify: false,
      lib: {
        entry: fileURLToPath(new URL('fakeBluetooth.ts', import.meta.url)),
        formats: ['iife'],
        name: 'fakeBluetooth',
      },
    },
  });
  const [library] = Array.isArray(result) ? result : [result];
  if (!library || !('output' in library)) throw new Error('The fake did not build');
  return library.output[0].code;
}

type Fixtures = {
  /** A page whose `navigator.bluetooth` is the fake, not yet anywhere. */
  fakeBluetoothPage: Page;
  /** The editor, connected through the real Web Bluetooth transport. */
  connectedEditor: Page;
};

export const test = base.extend<Fixtures, { fakeScript: string }>({
  // Playwright reads a fixture's needs from this pattern, here none.
  // eslint-disable-next-line no-empty-pattern
  fakeScript: [async ({}, use) => use(await bundle()), { scope: 'worker' }],
  fakeBluetoothPage: async ({ page, fakeScript }, use) => {
    await page.addInitScript({ content: fakeScript });
    await use(page);
  },
  connectedEditor: async ({ fakeBluetoothPage: page }, use) => {
    await page.goto('editor/');
    await connect(page);
    await use(page);
  },
});
