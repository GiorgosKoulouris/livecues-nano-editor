import { expect, test, type Page } from '@playwright/test';
import { KEY_VARIANTS } from '../src/ui/keyVariants.ts';
import { expectNoAxeViolations } from './support/axe.ts';
import { loadFonts } from './support/fonts.ts';
import { GALLERY_SERVER } from './support/urls.ts';

test.use({ baseURL: GALLERY_SERVER });

const specimen = (page: Page, id: string) => page.locator(`[data-specimen="${id}"]`);

test.beforeEach(async ({ page }) => {
  await page.goto('editor/?gallery');
  await expect(page.getByRole('heading', { name: 'Component gallery' })).toBeVisible();
  await loadFonts(page);
});

test('matches the baseline of every resting state', async ({ page }) => {
  const specimens = await page.locator('[data-specimen]').all();
  expect(specimens.length).toBeGreaterThan(40);
  for (const element of specimens) {
    const id = await element.getAttribute('data-specimen');
    await expect.soft(element).toHaveScreenshot(`${id}.png`);
  }
});

for (const variant of KEY_VARIANTS) {
  test(`matches the ${variant} key hovered, pressed and focused`, async ({ page }) => {
    const frame = specimen(page, `key-${variant}`);
    const key = frame.getByRole('button');

    await key.hover();
    await expect(frame).toHaveScreenshot(`key-${variant}-hover.png`);

    await page.mouse.down();
    await expect(frame).toHaveScreenshot(`key-${variant}-active.png`);
    await page.mouse.up();

    // Arrive by keyboard: Tab away and back, since a clicked key shows no ring.
    await page.mouse.move(0, 0);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(key).toBeFocused();
    await expect(frame).toHaveScreenshot(`key-${variant}-focus.png`);
  });
}

test('matches the dropdown hovered, focused and open', async ({ page }) => {
  const frame = specimen(page, 'dropdown');
  const trigger = frame.getByRole('combobox', { name: 'Model', exact: true });

  await trigger.hover();
  await expect(frame).toHaveScreenshot('dropdown-hover.png');

  await page.mouse.move(0, 0);
  await trigger.focus();
  await expect(frame).toHaveScreenshot('dropdown-focus.png');

  await page.keyboard.press('Enter');
  await expect(page.getByRole('listbox')).toBeVisible();
  await expect(page.getByRole('listbox')).toHaveScreenshot('dropdown-open.png');
});

test('matches the open dialog', async ({ page }) => {
  await page.getByRole('button', { name: 'Open dialog' }).click();
  await page.mouse.move(0, 0);
  await expect(page.getByRole('dialog')).toHaveScreenshot('dialog-open.png');
});

test('drags a knob, in Signal while held, and checks the value', async ({ page }) => {
  const frame = specimen(page, 'knob');
  const knob = frame.getByRole('slider', { name: 'Gain' });
  await knob.scrollIntoViewIfNeeded();
  const box = (await knob.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;

  await page.mouse.move(x, y);
  await page.mouse.down();
  // Past the knob's own edge: the drag keeps the pointer.
  await page.mouse.move(x, y - 40, { steps: 4 });
  await expect(knob).toHaveAttribute('aria-valuenow', '90');
  await expect(knob).toHaveAttribute('aria-valuetext', '90 %');
  await expect(frame).toHaveScreenshot('knob-dragging.png');
  await expect(frame.locator('[data-committed]')).toHaveAttribute('data-committed', '70');

  await page.mouse.up();
  await expect(knob).not.toHaveAttribute('data-dragging');
  await expect(frame.locator('[data-committed]')).toHaveAttribute('data-committed', '90');
});

test('works a knob by keyboard alone', async ({ page }) => {
  const knob = page.getByRole('slider', { name: 'Gain' });
  // Tab from the control before it, to arrive as a keyboard user does.
  await page.getByRole('button', { name: 'Open dialog' }).focus();
  await page.keyboard.press('Tab');
  await expect(knob).toBeFocused();
  await expect(specimen(page, 'knob')).toHaveScreenshot('knob-focus.png');

  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('PageDown');
  await expect(knob).toHaveAttribute('aria-valuenow', '61');

  await page.keyboard.press('Enter');
  const field = page.getByRole('textbox', { name: 'Gain' });
  await expect(field).toBeFocused();
  await expectNoAxeViolations(page);
  await expect(specimen(page, 'knob')).toHaveScreenshot('knob-editing.png');
  await page.keyboard.type('25');
  await page.keyboard.press('Enter');
  await expect(knob).toHaveAttribute('aria-valuenow', '25');
  await expect(knob).toBeFocused();
});

test('matches the large knob at rest, focused, dragged and typed into', async ({ page }) => {
  const frame = specimen(page, 'knob-large');
  const knob = frame.getByRole('slider', { name: 'Drive' });
  await knob.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await expect(frame).toHaveScreenshot('knob-large.png');
  await knob.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(knob).toBeFocused();
  await expect(frame).toHaveScreenshot('knob-large-focus.png');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Drive' })).toBeFocused();
  await expect(frame).toHaveScreenshot('knob-large-editing.png');
  await page.keyboard.press('Escape');
  const box = (await knob.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 40, { steps: 4 });
  await expect(frame).toHaveScreenshot('knob-large-dragging.png');
  await page.mouse.up();
  await expect(specimen(page, 'knob-large-disabled')).toHaveScreenshot('knob-large-disabled.png');
  await expect(specimen(page, 'knob-large-bipolar')).toHaveScreenshot('knob-large-bipolar.png');
});

test('turns a knob with the wheel without scrolling the page', async ({ page }) => {
  const knob = page.getByRole('slider', { name: 'Gain' });
  await knob.scrollIntoViewIfNeeded();
  await page.setViewportSize({ width: 1280, height: 400 });
  await knob.hover();
  const scrolled = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, -100);
  await expect(knob).toHaveAttribute('aria-valuenow', '71');
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
});

test('has no axe violations', async ({ page }) => {
  await expectNoAxeViolations(page);
});

test('has no axe violations with the dropdown open', async ({ page }) => {
  await page.getByRole('combobox', { name: 'Model', exact: true }).click();
  await expect(page.getByRole('listbox')).toBeVisible();
  // Only the list: an open Radix Select hides the rest of the page and traps focus in the list,
  // which axe reports against the hidden page. The closed page is checked above.
  await expectNoAxeViolations(page, { include: '[role="listbox"]' });
});

test('has no axe violations with the dialog open', async ({ page }) => {
  await page.getByRole('button', { name: 'Open dialog' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectNoAxeViolations(page);
});
