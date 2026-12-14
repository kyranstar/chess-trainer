/**
 * ADR-091: the climb. Each position solved makes the next one 50 harder, a miss keeps the
 * height, and the third miss ends it. Its number is the hardest position solved; the best
 * shows in Practice and on the done card, and the misses come back in review.
 */
import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { failPuzzle, openApp, solvePuzzle, storedAttempts } from './helpers';

const RATING = new Map<string, number>((JSON.parse(readFileSync('public/packs/lichess-core.json', 'utf8')) as { id: string; rating: number }[]).map((p) => [p.id, p.rating]));
const ratingOnScreen = async (page: Page) => RATING.get((await page.getByTestId('puzzle').getAttribute('data-puzzle-id'))!)!;

test('a climb goes up after a solve, holds after a miss, ends at the third miss, and its best shows in Practice', async ({ page }) => {
  await openApp(page, '#/practice');
  const row = page.getByTestId('practice-climb');
  await expect(row).toContainText('Harder after each solve, until three misses');
  await row.click();

  const climb = page.getByTestId('climb');
  await expect(climb).toHaveAttribute('data-misses', '0');
  // Someone new is at 800: the climb starts 300 under it.
  await expect(climb).toHaveAttribute('data-height', '500');
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  const first = await ratingOnScreen(page);
  expect(Math.abs(first - 500)).toBeLessThanOrEqual(60);
  await expect(page.getByTestId('run-note')).toHaveText('500 · 3 misses left');
  await solvePuzzle(page);
  await expect(climb).toHaveAttribute('data-height', '550');
  await page.getByTestId('next').click();

  const asked: number[] = [];
  for (let miss = 1; miss <= 3; miss++) {
    if (miss === 2) {
      // A reload in the middle (an update, the app put away): the climb goes on where it was (ADR-111).
      await page.reload();
      await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
      await expect(climb).toHaveAttribute('data-misses', '1');
      await expect(climb).toHaveAttribute('data-height', '550');
    }
    await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
    asked.push(await ratingOnScreen(page));
    await failPuzzle(page);
    await expect(climb).toHaveAttribute('data-misses', String(miss));
    await expect(climb).toHaveAttribute('data-height', '550');
    // A miss is the usual wrong-move screen: try again (or see the answer), then on.
    await solvePuzzle(page);
    await page.getByTestId('next').click();
  }
  console.log('climb', first, asked);
  for (const r of asked) expect(Math.abs(r - 550)).toBeLessThanOrEqual(60);

  const end = page.getByTestId('climb-end');
  await expect(end).toBeVisible();
  await expect(end.getByRole('heading')).toHaveText(`Reached ${first}.`);
  await expect(page.getByTestId('climb-best')).toHaveText('New best.');
  expect((await storedAttempts(page)).map((a) => a.outcome).sort()).toEqual(['fail', 'fail', 'fail', 'success']);

  // Again: a new climb from the bottom.
  await page.getByTestId('climb-again').click();
  await expect(page.getByTestId('climb')).toHaveAttribute('data-misses', '0');
  // Three misses brought the level down, so the next climb starts lower, never under 400.
  expect(Number(await page.getByTestId('climb').getAttribute('data-height'))).toBeLessThanOrEqual(500);
  expect(Number(await page.getByTestId('climb').getAttribute('data-height'))).toBeGreaterThanOrEqual(400);

  await page.goto('./#/practice');
  await expect(row).toContainText(`Best ${first}`);
  // The three misses are in the review queue.
  await expect(page.getByTestId('practice-review')).toContainText('3 in the queue');
});
