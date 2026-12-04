/** The Preset list of the editor. */
import type { Page } from '@playwright/test';

export const presets = (page: Page) => page.getByRole('navigation', { name: 'Presets' });
export const row = (page: Page, name: RegExp) => presets(page).getByRole('button', { name });
