import { defineConfig } from '@playwright/test';

const externalBase = process.env.MY_WORKSHOP_TEST_URL;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '*.spec.ts',
  workers: 1,
  use: {
    baseURL: externalBase ?? 'http://127.0.0.1:5174',
    viewport: { width: 1440, height: 1000 },
    screenshot: 'only-on-failure',
  },
  webServer: externalBase
    ? undefined
    : {
        command: 'npm run dev -- --port 5174 --strictPort',
        url: 'http://127.0.0.1:5174',
        reuseExistingServer: true,
      },
});
