import { defineConfig, devices } from '@playwright/test';
import { resolveBasePath } from './config/basePath.ts';

// The tests run against the production build, under the same base path as the deployed site.
const url = `http://localhost:4173${resolveBasePath(process.env.BASE_PATH, true)}`;

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  use: { baseURL: url },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url,
    reuseExistingServer: false,
    // Lets Vite remove its lock file. Killed outright, it can block the next run.
    gracefulShutdown: { signal: 'SIGINT', timeout: 5000 },
  },
});
