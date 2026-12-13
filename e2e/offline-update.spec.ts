import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { openApp } from './helpers';

// A new version reaches the phone when the app comes back into view (ADR-094). The next
// version is stood in for by the same service worker with one more line, served from here.
// Chromium only (the file name keeps it out of WebKit, as for the other service-worker tests).

/** The service worker is active and, after one reload, controls the page, as on a phone that opened the app before. */
async function installed(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

/** From now on the preview server hands this browser a next version of the service worker (vite.config.ts). */
async function nextVersionOnServer(context: BrowserContext, baseURL: string) {
  await context.addCookies([{ name: 'next-version', value: '1', url: baseURL }]);
}

/** What the service worker registration holds, for the log when a test fails. */
const workers = (page: Page) =>
  page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    return { installing: !!r?.installing, waiting: !!r?.waiting, active: !!r?.active, controlled: !!navigator.serviceWorker.controller };
  }).catch(() => 'page reloading');

const backInView = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

test('a new version found on coming back to the home screen is taken at once', async ({ page, context, baseURL }) => {
  await openApp(page);
  await installed(page);
  await page.evaluate(() => ((window as unknown as { mark: number }).mark = 1));
  await nextVersionOnServer(context, baseURL!);
  const reloaded = page.waitForEvent('load', { timeout: 45_000 });
  await backInView(page);
  setTimeout(() => void workers(page).then((w) => console.log('after coming back:', JSON.stringify(w))), 8_000);
  await reloaded;
  await expect(page.getByTestId('app')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { mark?: number }).mark)).toBeUndefined();
  await expect(page.getByText('A new version is ready')).toHaveCount(0);
});

test('with a board on screen the new version waits for Update now', async ({ page, context, baseURL }) => {
  await openApp(page);
  await installed(page);
  await page.goto('./#/practice/run?concept=tactics.double-attack');
  await expect(page.locator('html.focus-mode')).toHaveCount(1);
  await page.evaluate(() => ((window as unknown as { mark: number }).mark = 1));
  await nextVersionOnServer(context, baseURL!);
  await backInView(page);
  setTimeout(() => void workers(page).then((w) => console.log('board, after coming back:', JSON.stringify(w))), 8_000);
  await expect(page.getByText('A new version is ready')).toBeVisible({ timeout: 45_000 });
  expect(await page.evaluate(() => (window as unknown as { mark?: number }).mark)).toBe(1);
  const reloaded = page.waitForEvent('load');
  await page.getByRole('button', { name: 'Update now' }).click();
  await reloaded;
  await expect(page.getByText('A new version is ready')).toHaveCount(0);
});
