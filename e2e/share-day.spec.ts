/**
 * ADR-089: "Share today" on the done card (its one filled button since ADR-105) sends the day's grid as text, with a picture of the
 * day where the device can share a file, and copies the text where there is no share sheet.
 */
import { expect, type Page, test } from '@playwright/test';
import { openApp, solvePuzzle } from './helpers';

type Seen = { title?: string; text?: string; files?: { name: string; type: string; width: number; height: number }[] };

async function finishADay(page: Page) {
  await page.clock.install({ time: new Date(2026, 11, 2, 18, 0, 0) });
  await openApp(page, '#/today');
  await page.getByTestId('start-session').click();
  const run = page.getByTestId('session-run');
  for (const part of ['learn', 'apply']) {
    await expect(run).toHaveAttribute('data-block', part);
    await expect(async () => {
      await page.getByTestId('end-block').click({ timeout: 2_000 });
      await expect(run).not.toHaveAttribute('data-block', part, { timeout: 5_000 });
    }).toPass({ timeout: 20_000 });
  }
  await solvePuzzle(page);
  await page.getByTestId('next').click();
  await solvePuzzle(page);
  await page.getByTestId('next').click();
  // Tapped again when the tap guard swallowed a tap (flaky on WebKit, 2026-12-14).
  await expect(async () => {
    if (await page.getByTestId('end-block').isVisible()) await page.getByTestId('end-block').click({ timeout: 2_000 });
    await page.getByTestId('end-confirm-yes').click({ timeout: 2_000 });
    await expect(page.getByTestId('summary')).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByTestId('summary')).toContainText('Done for today');
}

// With a hardest position, the link opens it (ADR-090); without one, the app.
const DAY_TEXT = /^Chess Trainer · Dec 2\n🟩🟩 test\n2 of 2( · hardest solved \d+\nhttp:\/\/localhost:4173\/#\/try\/[A-Za-z0-9]+\/\S+_[wb]_\S+\/[a-h1-8qrbn.]+|\nhttp:\/\/localhost:4173\/)$/;

test("the day's grid and its picture go to the share sheet", async ({ page }) => {
  // A share sheet that can take files and notes what it was given (a phone's cannot be driven).
  await page.addInitScript(() => {
    const w = window as unknown as { __shared: Seen[] };
    w.__shared = [];
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (d: ShareData) => {
        const files = await Promise.all((d.files ?? []).map(async (f) => {
          const bmp = await createImageBitmap(f);
          return { name: f.name, type: f.type, width: bmp.width, height: bmp.height };
        }));
        w.__shared.push({ title: d.title, text: d.text, files });
      },
    });
  });
  await finishADay(page);
  const share = page.getByTestId('share-day');
  await expect(share).toHaveText('Share today');
  // The one filled button on the done card (ADR-105); Climb and Keep practising beside each other under it.
  await expect(page.locator('[data-testid=today] .actions > .primary')).toHaveCount(1);
  await expect(share).toHaveClass(/primary/);
  await expect(page.locator('.done-more a')).toHaveText([/^Climb/, 'Keep practising']);
  // The old link to the app is not on a day with answers; the picture is ready before the tap.
  await expect(page.locator('.summary-share')).toHaveCount(0);
  await expect(share).toHaveAttribute('data-ready', 'image', { timeout: 15_000 });
  await share.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __shared: Seen[] }).__shared.length)).toBe(1);
  const [seen] = await page.evaluate(() => (window as unknown as { __shared: Seen[] }).__shared);
  expect(seen!.title).toBe('Chess Trainer');
  expect(seen!.text).toMatch(DAY_TEXT);
  expect(seen!.files).toEqual([{ name: 'chess-trainer-2026-12-02.png', type: 'image/png', width: 1080, height: 1080 }]);
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  // The link in the text opens the day's hardest position.
  const link = seen!.text!.split('\n').at(-1)!;
  if (link.includes('#/try/')) {
    await page.goto(link);
    await expect(page.getByTestId('try-page')).toContainText('to move. Find the best move.');
  }
});

test('with no share sheet the text is copied', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'the clipboard can be read back in Chromium only');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
  await finishADay(page);
  const share = page.getByTestId('share-day');
  await share.click();
  await expect(share).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(DAY_TEXT);
});
