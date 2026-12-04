import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from './support/axe.ts';
import { loadFonts } from './support/fonts.ts';

test('shows the top of the help page', async ({ page }) => {
  await page.goto('help/');
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible();
  await loadFonts(page);
  await expect(page).toHaveScreenshot('help.png');
  await expectNoAxeViolations(page);
});

test('reads offline, with no images', async ({ page, context }) => {
  await page.goto('help/');
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);

  await page.getByRole('link', { name: 'Credits and licences' }).click();
  await expect(page.locator('#credits')).toBeInViewport();
  await expect(page.locator('img, picture, video, iframe, object')).toHaveCount(0);
});

test('opens from the editor at the section for what is on screen', async ({ page }) => {
  await page.goto('editor/?demo');
  await page.getByRole('button', { name: 'Tuner' }).click();

  const opened = page.waitForEvent('popup');
  await page.getByRole('banner').getByRole('link', { name: 'Help' }).click();
  const help = await opened;

  await expect(help).toHaveURL(/\/help\/#tuner-and-tempo$/);
  await expect(help.getByRole('heading', { name: 'Tuner and Tempo' })).toBeInViewport();
  await expect(help.getByRole('heading', { level: 1 })).not.toBeInViewport();
});
