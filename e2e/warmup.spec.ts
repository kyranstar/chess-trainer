/**
 * ADR-108: a day with reviews opens on the warm-up, two easy positions and one review, and the
 * practice asks the rest of the day's reviews one after each of its own positions.
 */
import { expect, test } from '@playwright/test';
import { failPuzzle, openApp, solvePuzzle, storedAttempts } from './helpers';

test('a day with reviews opens on two easy positions and one review, and the practice asks the next review after its first position', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 2, 18, 0, 0) });
  // Two misses in a climb put two positions in the review queue.
  await openApp(page, '#/practice');
  await page.getByTestId('practice-climb').click();
  for (let miss = 0; miss < 2; miss++) {
    await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
    await failPuzzle(page);
    await solvePuzzle(page);
    await page.getByTestId('next').click();
  }
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');

  // Two days on, both are due.
  await page.clock.setSystemTime(new Date(2026, 11, 4, 18, 0, 0));
  await page.goto('./#/today');
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  // The answers in today's session, the one the first warm-up answer belongs to (the climb's answers are from another).
  const contexts = async () => {
    const all = (await storedAttempts(page)).sort((x, y) => x.ts - y.ts);
    const today = all.find((a) => a.context === 'warmup')?.sessionId;
    return all.filter((a) => today && a.sessionId === today).map((a) => a.context);
  };
  await page.getByTestId('start-session').click();

  const run = page.getByTestId('session-run');
  await expect(run).toHaveAttribute('data-block', 'review');
  await expect(run.locator('.run-name')).toHaveText('1. Warm-up');
  const dots = page.getByTestId('run-progress');
  await expect(dots).toHaveAttribute('data-total', '3');
  for (let i = 0; i < 3; i++) {
    await expect(dots).toHaveAttribute('data-done', String(i));
    await solvePuzzle(page);
    await page.getByTestId('next').click();
  }
  await expect(page.getByTestId('between')).toHaveAttribute('data-from', 'review');
  await expect(page.getByTestId('between')).toContainText('Warm-up done');
  await expect.poll(contexts).toEqual(['warmup', 'warmup', 'review']);

  // The lesson, left by the bar's button; then the practice: one of its own positions, then the other review.
  await page.getByTestId('between-continue').click();
  await expect(run).toHaveAttribute('data-block', 'learn');
  await expect(async () => {
    await page.getByTestId('end-block').click({ timeout: 2_000 });
    await expect(run).not.toHaveAttribute('data-block', 'learn', { timeout: 5_000 });
  }).toPass({ timeout: 20_000 });
  await expect(run).toHaveAttribute('data-block', 'apply');
  for (let i = 0; i < 2; i++) {
    await solvePuzzle(page);
    await page.getByTestId('next').click();
  }
  await expect.poll(contexts).toEqual(['warmup', 'warmup', 'review', 'apply', 'review']);
  // The review was not one of the practice's positions.
  await expect(page.getByTestId('run-progress')).toHaveAttribute('data-done', '1');
});
