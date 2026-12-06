import { defineConfig, devices } from '@playwright/test';

// A dedicated port, and never reusing a running server: the tests always run against
// a fresh production build, not whatever dev server happens to be open.
const PORT = 4318;
const BASE_PATH = '/fhir-patient-timeline/';

export default defineConfig({
  testDir: 'tests',
  // Vitest owns *.test.*; Playwright owns *.spec.*.
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}${BASE_PATH}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}${BASE_PATH}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
