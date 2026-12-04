import { defineConfig, devices } from '@playwright/test';
import { resolveBasePath } from './config/basePath.ts';
import { GALLERY_PORT, GALLERY_SERVER } from './e2e/support/urls.ts';

// The tests run against the production build, under the same base path as the deployed site.
const url = `http://localhost:4173${resolveBasePath(process.env.BASE_PATH, true)}`;

const server = {
  reuseExistingServer: false,
  // Lets Vite remove its lock file. Killed outright, it can block the next run.
  gracefulShutdown: { signal: 'SIGINT' as const, timeout: 5000 },
};

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  // Baselines are made inside the devcontainer only (spec §13), so they carry no platform suffix.
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFileName}/{arg}{ext}',
  use: { baseURL: url },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      ...server,
      command: 'npm run build && npm run preview -- --port 4173 --strictPort',
      url,
    },
    {
      ...server,
      // Its own mode, so Vite allows it beside a running `npm run dev`.
      command: `npm run dev -- --mode gallery --port ${GALLERY_PORT} --strictPort`,
      url: GALLERY_SERVER,
    },
  ],
});
