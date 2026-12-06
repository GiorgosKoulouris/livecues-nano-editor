import { expect, test, type Page } from '@playwright/test';
import type { DemoDevice } from '../src/demo/device.ts';
import type { Session } from '../src/session/session.ts';
import { expectNoAxeViolations } from './support/axe.ts';
import { loadFonts } from './support/fonts.ts';
import { presets, row } from './support/presets.ts';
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
  // The Snapshot's reading line goes once the Stored Settings are in.
  await expect(guard.getByText(/Still reading the settings/)).toBeHidden();
  await matches(page, 'guard.png');

  await guard.getByRole('button', { name: 'Discard' }).click();
  await expect(row(page, /03 Brit Crunch/)).toHaveAttribute('aria-current', 'true');
});

test('Saves an edit, which is still there when the Preset is loaded again', async ({ page }) => {
  await openDemo(page);
  const gain = page.getByRole('slider', { name: 'Gain' });
  const glass = row(page, /01 Glass Clean/);
  await gain.press('End');
  await expect(row(page, /01 Glass Clean Unsaved Changes/)).toContainText('*');

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(glass).not.toContainText('*');

  await row(page, /02 Edge of Breakup/).click();
  await expect(row(page, /02 Edge of Breakup/)).toHaveAttribute('aria-current', 'true');
  await expect(gain).not.toHaveAttribute('aria-valuetext', '10.0');
  await glass.click();
  await expect(glass).toHaveAttribute('aria-current', 'true');
  await expect(gain).toHaveAttribute('aria-valuetext', '10.0');
});

test('Renames the Loaded Preset, saying which name rule is broken', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Rename Preset' });
  const field = dialog.getByRole('textbox', { name: 'Preset name' });
  await field.fill('abc');
  await expect(dialog.getByRole('alert')).toHaveText('Use at least 4 characters.');
  await matches(page, 'rename.png');

  await field.fill('Fresh Name');
  await field.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(row(page, /01 Fresh Name/)).toBeVisible();
});

test('turns Gain, which reaches the Demo Device and marks Unsaved Changes', async ({ page }) => {
  await openDemo(page);
  // The dump that follows the write is the Demo Device's own answer.
  const dumpedSinceWrite = () =>
    page.evaluate(() => {
      const { session } = (window as unknown as DemoWindow).nanoEditorDemo;
      const types = session.log.entries().map((e) => ('type' in e ? e.type : null));
      const written = types.lastIndexOf('Value');
      return written !== -1 && types.lastIndexOf('StateResponse') > written;
    });

  const gain = page.getByRole('slider', { name: 'Gain' });
  await gain.press('End');

  await expect(row(page, /01 Glass Clean Unsaved Changes/)).toContainText('*');
  await expect.poll(dumpedSinceWrite).toBe(true);

  // Read afresh, so that nothing shown is the editor's own prediction.
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Disconnect' }).click();
  await page.getByRole('button', { name: 'Connect' }).click();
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
  await page.getByRole('button', { name: /^Capture Slot/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Capture Slot' });
  // The 25 Capture Slots, then the Demo Device's 23 factory Captures.
  await expect(dialog.getByRole('button', { name: /^\d+ / })).toHaveCount(25);
  await expect(
    dialog.getByRole('group', { name: 'Library · Factory' }).getByRole('button'),
  ).toHaveCount(23);
  await expectNoAxeViolations(page);
  await matches(page, 'capture-slots.png');
});

test('shows the Cab/IR panel, with a mic and position for a factory cab', async ({ page }) => {
  await openDemo(page);
  const chain = page.getByRole('list', { name: 'Signal Chain' });

  await chain.getByRole('button', { name: /^Cab\/IR/ }).click();
  await expect(page.getByRole('combobox', { name: 'Position' })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByRole('combobox', { name: 'Mic' }).click();
  await expect(page.getByRole('option')).toHaveCount(5);
  await expectNoAxeViolations(page, { include: '[role="listbox"]' });
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /^Cab Slot/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Cab Slot' });
  await expect(dialog.getByRole('group', { name: 'Cab Slot' }).getByRole('button')).toHaveCount(5);
  await matches(page, 'cab-slots.png');
});

test('loads a Library Capture into a Capture Slot', async ({ page }) => {
  await openDemo(page);
  const chain = page.getByRole('list', { name: 'Signal Chain' });
  await chain.getByRole('button', { name: /^Capture/ }).click();
  const choice = page.getByRole('button', { name: /^Capture Slot/ });

  await choice.click();
  await page.getByRole('button', { name: 'Anima Fuzz 8', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Load from the Library' });
  await expect(dialog).toBeVisible();
  await expectNoAxeViolations(page);

  await dialog.getByRole('button', { name: 'Load' }).click();
  await expect(choice).toHaveText(/7 Anima Fuzz 8/);
});

test('shows an FX Block panel, with its Models arranged by Role', async ({ page }) => {
  await openDemo(page);
  const chain = page.getByRole('list', { name: 'Signal Chain' });

  await chain.getByRole('button', { name: /Post FX 2/ }).click();
  await expect(page.getByText('Switch on to edit its settings')).toBeVisible();
  await expectNoAxeViolations(page);

  await page.getByRole('switch', { name: 'Post FX 2' }).click();
  await expect(page.getByRole('combobox', { name: 'Sync Note' })).toBeDisabled();
  // Legends of one row share a top line, whatever control is under them.
  const rows = await page.evaluate(() => {
    const byRow = new Map<number, Set<number>>();
    for (const cell of document.querySelectorAll('[data-cell]')) {
      const legend = cell.querySelector('.legend')!;
      const row = Math.round(cell.getBoundingClientRect().top);
      byRow.set(row, (byRow.get(row) ?? new Set()).add(legend.getBoundingClientRect().top));
    }
    return [...byRow.values()].map((tops) => tops.size);
  });
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every((distinct) => distinct === 1)).toBe(true);
  await matches(page, 'fx.png');

  await page.getByRole('button', { name: /^Model / }).click();
  await expect(page.getByRole('group', { name: 'Delay' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Filter Models' })).toBeFocused();
  await matches(page, 'fx-models.png');
});

test('lays a grouped FX Model out in clusters that never scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openDemo(page);
  await page
    .getByRole('list', { name: 'Signal Chain' })
    .getByRole('button', { name: /Post FX 2/ })
    .click();
  await page.getByRole('switch', { name: 'Post FX 2' }).click();
  await page.getByRole('button', { name: /^Model / }).click();
  await page.getByRole('option', { name: 'Dual Delay' }).click();
  await expect(page.getByRole('slider', { name: 'Mix' })).toBeVisible();
  const groups = page.getByRole('region', { name: 'Post FX 2' }).getByRole('group');
  await expect(groups).toHaveCount(7);
  await expect(groups.last()).toHaveAccessibleName('Output');
  const overflow = () =>
    page.evaluate(() => {
      const area = document.querySelector('[class*="params"]')!;
      return area.scrollWidth - area.clientWidth;
    });
  expect(await overflow()).toBeLessThanOrEqual(0);
  await matches(page, 'fx-grouped.png');

  // Narrower, the clusters stack and rows rebalance, still without scrolling.
  await page.setViewportSize({ width: 700, height: 800 });
  await expect.poll(overflow).toBeLessThanOrEqual(0);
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

test('warns before experimental actions are first turned on', async ({ page }) => {
  await openDemo(page);
  const menu = page.getByRole('button', { name: 'Menu' });
  const item = page.getByRole('menuitemcheckbox', { name: 'Experimental actions' });

  // By keyboard throughout.
  await menu.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Report a problem' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Copy log' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(item).toBeFocused();
  await expect(item).toHaveAttribute('aria-checked', 'false');
  await expectNoAxeViolations(page, { include: '[role="menu"]' });
  await item.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Turn on experimental actions?' });
  await expect(dialog).toBeVisible();
  await matches(page, 'experimental.png');

  await dialog.getByRole('button', { name: 'Turn on' }).press('Enter');
  await expect(dialog).toBeHidden();
  await page.reload();
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(item).toHaveAttribute('aria-checked', 'true');
});

test('shows the log for a problem report', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Report a problem' }).click();
  const dialog = page.getByRole('dialog', { name: 'Report a problem' });
  const log = dialog.getByRole('region', { name: 'Log' });
  await expect(log).toContainText('DeviceInfoRequest');
  await loadFonts(page);
  await page.mouse.move(0, 0);
  // The log's times differ from run to run.
  await expect(page).toHaveScreenshot('report.png', {
    mask: [page.getByTestId('version'), log],
  });
  await expectNoAxeViolations(page);
});

test('keeps a Snapshot of a Save, and restores it', async ({ page }) => {
  // The Snapshot's date and time are in the picture.
  await page.clock.setFixedTime(new Date('2026-01-02T10:00:00Z'));
  await openDemo(page);
  const gain = page.getByRole('slider', { name: 'Gain' });
  const before = await gain.getAttribute('aria-valuetext');
  await gain.press('End');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(row(page, /01 Glass Clean/)).not.toContainText('*');

  const menu = page.getByRole('button', { name: 'Menu' });
  await menu.click();
  await page.getByRole('menuitemcheckbox', { name: 'Experimental actions' }).click();
  await page.getByRole('button', { name: 'Turn on' }).click();
  await menu.click();
  await page.getByRole('menuitem', { name: 'Snapshots' }).click();
  const list = page.getByRole('dialog', { name: 'Snapshots' });
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await matches(page, 'snapshots.png');

  await list.getByRole('button', { name: 'Restore EXP' }).click();
  const summary = page.getByRole('dialog', { name: 'Restored “Glass Clean”' });
  await summary.getByRole('button', { name: 'Close' }).click();
  await expect(row(page, /01 Glass Clean Unsaved Changes/)).toContainText('*');
  await expect(gain).toHaveAttribute('aria-valuetext', before!);
});

test('exports a Preset File and imports it again', async ({ page }) => {
  await openDemo(page);
  const menu = page.getByRole('button', { name: 'Menu' });
  await menu.click();
  await page.getByRole('menuitemcheckbox', { name: 'Experimental actions' }).click();
  await page.getByRole('button', { name: 'Turn on' }).click();

  await page.getByRole('button', { name: 'Export' }).click();
  const prompt = page.getByRole('dialog', { name: /Briefly switch on \d FX Blocks/ });
  await expect(prompt).toBeVisible();
  await matches(page, 'export.png');

  const download = page.waitForEvent('download');
  await prompt.getByRole('button', { name: 'Yes' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Glass Clean.nanopreset.json');

  // The off blocks left Unsaved Changes, so the guard comes first.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import EXP' }).click();
  await (await chooser).setFiles(await file.path());
  const guard = page.getByRole('dialog', { name: 'Unsaved Changes' });
  await guard.getByRole('button', { name: 'Discard' }).click();

  const summary = page.getByRole('dialog', { name: 'Imported “Glass Clean”' });
  await expect(summary).toBeVisible();
  await expectNoAxeViolations(page);
  await summary.getByRole('button', { name: 'Close' }).click();
  await expect(row(page, /01 Glass Clean Unsaved Changes/)).toContainText('*');
});

test('Moves a dragged Preset, and offers the others in a row menu', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Experimental actions' }).click();
  await page.getByRole('button', { name: 'Turn on' }).click();

  await row(page, /^01 Glass Clean/).dragTo(row(page, /^03 Brit Crunch/));
  await expect(row(page, /^03 Glass Clean/)).toHaveAttribute('aria-current', 'true');
  await expect(row(page, /^02 Brit Crunch/)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Actions for slot 02' }).click();
  await expect(page.getByRole('menuitem')).toHaveCount(3);
  await loadFonts(page);
  await expect(page).toHaveScreenshot('row-menu.png', { mask: [page.getByTestId('version')] });
  await expectNoAxeViolations(page, { include: '[role="menu"]' });

  await page.getByRole('menuitem', { name: 'Copy current sound here EXP' }).click();
  await expect(page.getByRole('dialog', { name: 'Copy to slot 02?' })).toBeVisible();
  await expectNoAxeViolations(page);
});

test('assigns a Preset to a Footswitch Slot', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Experimental actions' }).click();
  await page.getByRole('button', { name: 'Turn on' }).click();
  const strip = page.getByRole('region', { name: 'Footswitches' });

  await strip.getByRole('button', { name: /^B2 / }).click();
  const dialog = page.getByRole('dialog', { name: 'Assign Footswitch Slot B2' });
  await dialog.getByRole('combobox', { name: 'Preset' }).click();
  await page.getByRole('option', { name: /^05 / }).click();
  await matches(page, 'footswitch.png');

  await dialog.getByRole('button', { name: 'Assign EXP' }).click();
  await expect(strip.getByRole('button', { name: /^B2 05 / })).toBeVisible();
});

test('opens the Tuner from the pedal, follows the drifting note and closes with Esc', async ({
  page,
}) => {
  await openDemo(page);
  await page.evaluate(() => (window as unknown as DemoWindow).nanoEditorDemo.device.setTuner(true));
  const needle = page.getByRole('meter', { name: 'Cents' });
  await expect(page.getByTestId('tuner-note')).toHaveText('E');
  const first = await needle.getAttribute('aria-valuenow');
  await expect(needle).not.toHaveAttribute('aria-valuenow', first!);

  // The note drifts, so its needle and cents are masked.
  await loadFonts(page);
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('tuner.png', {
    mask: [page.getByTestId('version'), needle, page.getByTestId('tuner-cents')],
  });
  await expectNoAxeViolations(page);

  await page.keyboard.press('Escape');
  await expect(needle).toBeHidden();
  await expect(page.getByRole('slider', { name: 'Gain' })).toBeVisible();
});

test('opens the Tempo panel with the Metronome and closes it with Esc', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('button', { name: 'Tempo' }).click();
  await expect(page.getByRole('slider', { name: 'BPM' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Metronome' })).toBeVisible();

  await loadFonts(page);
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('tempo.png', { mask: [page.getByTestId('version')] });
  await expectNoAxeViolations(page);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('slider', { name: 'Gain' })).toBeVisible();
});

test('goes home from the lockup of the Demo without asking', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('link', { name: 'LiveCues NanoEditor' }).click();
  await expect(page.getByRole('link', { name: 'Try the Demo' })).toBeVisible();
});

test('Sizes the Preset sidebar to the window, and cuts a long name short', async ({ page }) => {
  const width = () =>
    presets(page).evaluate((nav) => nav.parentElement!.getBoundingClientRect().width);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openDemo(page);
  expect(await width()).toBeCloseTo(288, 0);
  await page.setViewportSize({ width: 1920, height: 1000 });
  expect(await width()).toBeCloseTo(416, 0);

  const name = presets(page).locator('li').first().locator('[class*="name"]');
  await name.evaluate((el) => (el.textContent = 'W'.repeat(64)));
  expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await name.evaluate((el) => getComputedStyle(el).textOverflow)).toBe('ellipsis');
  await expect(presets(page).locator('li').first().getByRole('button')).toHaveAttribute(
    'title',
    'Glass Clean',
  );
});
