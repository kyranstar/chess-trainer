/**
 * ADR-095: since you started training. Every time control played since the first day of
 * training, its rating then and now, and the games won against what the ratings predicted.
 */
import { expect, type Page, test } from '@playwright/test';
import { openApp, solvePuzzle } from './helpers';

type Seed = [endDate: string, timeClass: string, playerRating: number, opponentRating: number, result: 'win' | 'draw' | 'loss'];

/** Rated Chess.com games, written as the app stores them. */
async function seedGames(page: Page, games: Seed[]) {
  await page.evaluate(async (rows) => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('chess-trainer');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('games', 'readwrite');
        const store = tx.objectStore('games');
        rows.forEach(([endDate, timeClass, playerRating, opponentRating, result], i) => {
          store.put({
            id: `seed-${i}`, source: 'chess.com', url: null, date: endDate, endDate, endTime: `12:${String(i).padStart(2, '0')}:00`,
            timeControl: timeClass === 'blitz' ? '300' : '600', timeClass, color: 'white', result, termination: null,
            playerRating, opponentRating, opponent: `seed${i}`, moves: ['e2e4', 'e7e5'], clocks: null, analysis: null, rated: true,
            importedAt: 1, updatedAt: 1, analysisKey: null,
          });
        });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
  }, games);
}

test('Progress shows each time control since training began, the rating both ways, and wins against the prediction', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 20, 9, 0, 0) });
  await openApp(page, '#/today');
  // The first answer makes 20 November the first day of training.
  await page.goto('./#/practice/run?concept=tactics.double-attack');
  await solvePuzzle(page);
  await seedGames(page, [
    ['2026-11-01', 'rapid', 500, 500, 'loss'],
    ['2026-11-02', 'rapid', 480, 480, 'draw'],
    ['2026-11-21', 'rapid', 520, 880, 'win'],
    ['2026-11-22', 'rapid', 540, 520, 'win'],
    ['2026-11-03', 'blitz', 430, 400, 'win'],
    ['2026-11-21', 'blitz', 410, 400, 'loss'],
  ]);
  await page.clock.setSystemTime(new Date(2026, 10, 23, 9, 0, 0));
  await page.goto('./#/progress');
  await page.reload();
  const card = page.getByTestId('since-card');
  await expect(card).toBeVisible();
  await expect(page.getByTestId('since-rating-rapid')).toHaveText('480 → 540 +60');
  await expect(page.getByTestId('since-rating-blitz')).toHaveText('430 → 410 −20');
  const rapid = page.getByTestId('since-rapid');
  await expect(rapid.locator('.since-bar').first()).toHaveAttribute('data-won', '2');
  await expect(rapid.locator('.since-bar').first()).toHaveAttribute('data-predicted', '0.6');
  await expect(rapid.locator('.since-bar').first()).toContainText('Since: won 2 of 2 · ratings said 0.6');
  await expect(rapid.locator('.since-bar.is-was')).toContainText('2 before: won ½ of 2');
  await expect(rapid).toContainText('few games');
  // Most games first: rapid has two since, blitz one.
  await expect(card.locator('.since-row').first()).toHaveAttribute('data-testid', 'since-rapid');
  await expect(page.getByTestId('since-blitz').locator('.since-bar').first()).toContainText('won 0 of 1');
});
