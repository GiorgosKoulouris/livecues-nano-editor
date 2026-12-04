import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { resolveBasePath } from './config/basePath.ts';

const { version } = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as {
  version: string;
};

export default defineConfig(({ command, isPreview }) => ({
  base: resolveBasePath(process.env.BASE_PATH, command === 'build' || isPreview === true),
  appType: 'mpa' as const,
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [react()],
  build: {
    rolldownOptions: {
      input: ['index.html', 'editor/index.html', 'help/index.html'],
    },
  },
  server: {
    watch: { usePolling: process.env.VITE_USE_POLLING === 'true' },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'config/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
    coverage: {
      provider: 'v8' as const,
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/**/*.fixtures.{ts,tsx}', 'src/test/**'],
      thresholds: {
        'src/codec/**': { lines: 90, branches: 90 },
        'src/session/**': { lines: 90, branches: 90 },
      },
    },
  },
}));
