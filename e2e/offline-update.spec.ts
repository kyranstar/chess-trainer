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

async function nextVersionOnServer(context: BrowserContext) {
  const asked: string[] = [];
  await context.route('**/sw.js', async (route) => {
    asked.push(route.request().url());
    const response = await route.fetch();
    await route.fulfill({ response, body: `${await response.text()}\n// next version` });
  });
  return asked;
}

const backInView = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

test('a new version found on coming back to the home screen is taken at once', async ({ page, context }) => {
  await openApp(page);
  await installed(page);
  await page.evaluate(() => ((window as unknown as { mark: number }).mark = 1));
  const asked = await nextVersionOnServer(context);
  const reloaded = page.waitForEvent('load', { timeout: 45_000 });
  await backInView(page);
  await reloaded;
  console.log(`sw.js asked ${asked.length} time(s)`);
  await expect(page.getByTestId('app')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { mark?: number }).mark)).toBeUndefined();
  await expect(page.getByText('A new version is ready')).toHaveCount(0);
});

test('with a board on screen the new version waits for Update now', async ({ page, context }) => {
  await openApp(page);
  await installed(page);
  await page.goto('./#/practice/run?concept=tactics.double-attack');
  await expect(page.locator('html.focus-mode')).toHaveCount(1);
  await page.evaluate(() => ((window as unknown as { mark: number }).mark = 1));
  await nextVersionOnServer(context);
  await backInView(page);
  await expect(page.getByText('A new version is ready')).toBeVisible({ timeout: 45_000 });
  expect(await page.evaluate(() => (window as unknown as { mark?: number }).mark)).toBe(1);
  const reloaded = page.waitForEvent('load');
  await page.getByRole('button', { name: 'Update now' }).click();
  await reloaded;
  await expect(page.getByText('A new version is ready')).toHaveCount(0);
});
