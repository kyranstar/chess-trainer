import { defineConfig, devices } from '@playwright/test';

/** End-to-end tests run against the production build served by `vite preview` (service worker included).
 *  On GitHub (CI set, ADR-088): one retry, so a flaky test shows as "flaky" in the report instead of failing the run,
 *  two workers, a cap on the whole run, and an HTML report kept with the run. */
const CI = !!process.env.CI;
const baseURL = 'http://localhost:4173/';

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  globalTimeout: CI ? 40 * 60_000 : undefined,
  reporter: CI ? [['list'], ['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL, trace: 'retain-on-failure',
    // WebKit can play through the host speakers even when headless.
    storageState: { cookies: [], origins: [{ origin: new URL(baseURL).origin, localStorage: [{ name: 'ct.sounds', value: 'off' }] }] },
  },
  webServer: { command: 'npm run preview', url: baseURL, reuseExistingServer: true, timeout: 60_000 },
  projects: [
    { name: 'iphone-webkit', use: { ...devices['iPhone 14'] }, testIgnore: /offline/ },
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
  ],
});
