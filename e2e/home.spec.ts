/**
 * ADR-069: the home screen shows how a person is doing (the run of days and this week, the
 * puzzle level, the course) around one filled block with the one thing to do, and a finished
 * day says "Done for today" with what it changed.
 */
import { expect, type Page, test } from '@playwright/test';
import { openApp, solvePuzzle } from './helpers';

async function endParts(page: Page, parts: string[]) {
  const run = page.getByTestId('session-run');
  for (const part of parts) {
    await expect(run).toHaveAttribute('data-block', part);
    await expect(async () => {
      await page.getByTestId('end-block').click({ timeout: 2_000 });
      await expect(run).not.toHaveAttribute('data-block', part, { timeout: 5_000 });
    }).toPass({ timeout: 20_000 });
  }
}

test('a first day, a finished day and the day after: the run of days, the level and the course on the home screen', async ({ page }) => {
  // A Wednesday.
  await page.clock.install({ time: new Date(2026, 11, 2, 18, 0, 0) });
  await openApp(page, '#/today');
  // Nothing done yet: no run, today ringed, the starting level, an empty course ring.
  await expect(page.getByTestId('streak')).toHaveAttribute('data-current', '0');
  await expect(page.getByTestId('streak')).toContainText('Start your run today');
  await expect(page.getByTestId('week')).toHaveAttribute('data-done', '0');
  await expect(page.locator('.week-day.is-today')).toHaveText('W');
  await expect(page.getByTestId('tile-level')).toContainText('800');
  await expect(page.getByTestId('tile-level')).toContainText('your starting level');
  await expect(page.getByTestId('tile-course')).toContainText('0 / 29');
  await expect(page.getByTestId('tile-rating')).toHaveCount(0);
  // One filled block, with the one button in it; nothing scrolls sideways.
  await expect(page.getByTestId('today-card').getByTestId('start-session')).toBeVisible();
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // The day's training, cut short: two puzzles solved in the test part.
  await page.getByTestId('start-session').click();
  await endParts(page, ['learn', 'apply']);
  await solvePuzzle(page);
  await page.getByTestId('next').click();
  await solvePuzzle(page);
  await page.getByTestId('next').click();
  await page.getByTestId('end-block').click();
  await page.getByTestId('end-confirm-yes').click();

  // Done for today: what the day changed, this week with today ticked, and the table one tap away.
  const done = page.getByTestId('summary');
  await expect(done).toContainText('Done for today');
  await expect(page.getByTestId('summary-time')).toContainText('2 positions');
  await expect(page.getByTestId('done-streak')).toHaveText('1day in a row');
  await expect(page.getByTestId('done-level')).toContainText(/^\+\d+level, now \d+$/);
  await expect(page.getByTestId('done-course')).toHaveText('0of 29 topics');
  await expect(done.getByTestId('week')).toHaveAttribute('data-done', '1');
  await expect(page.getByTestId('summary-unseen')).toBeHidden();
  await page.getByTestId('summary-details').locator('summary').click();
  await expect(page.getByTestId('summary-unseen')).toHaveText('2 of 2 solved first try');
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // The next morning the run is alive and says so; the level tile says what the week did.
  await page.goto('./#/learn');
  await page.clock.setSystemTime(new Date(2026, 11, 3, 8, 0, 0));
  await page.goto('./#/today');
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('streak')).toHaveAttribute('data-current', '1');
  await expect(page.getByTestId('streak')).toContainText('1 day in a row');
  await expect(page.locator('.week-day.is-done')).toHaveCount(1);
  await expect(page.locator('.week-day.is-today')).toHaveText('T');
  await expect(page.getByTestId('tile-level')).toContainText(/\+\d+ this week/);

  // Two days without training: the run is over and a new one is offered.
  await page.clock.setSystemTime(new Date(2026, 11, 5, 8, 0, 0));
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('streak')).toHaveAttribute('data-current', '0');
  await expect(page.getByTestId('streak')).toContainText('Start a new run today');
});
