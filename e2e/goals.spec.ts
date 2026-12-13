/**
 * ADR-097: the goals on Progress. From the day of the first play-out, the material lost to a move
 * in the 20 games before, the goal, and the games played toward the next 20.
 */
import { expect, type Page, test } from '@playwright/test';
import { openApp, solvePuzzle } from './helpers';

/** Rated 5-minute games with an analysis of 14 of his moves; a lossy one loses material on its 4th. */
async function seedGames(page: Page, rows: [date: string, lossy: boolean][]) {
  await page.evaluate(async (rows) => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('chess-trainer');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('games', 'readwrite');
        const store = tx.objectStore('games');
        rows.forEach(([date, lossy], i) => {
          const plies = Array.from({ length: 14 }, (_, k) => 2 * k);
          store.put({
            id: `goal-${i}`, source: 'chess.com', url: null, date, endDate: date, endTime: `12:${String(i).padStart(2, '0')}:00`,
            timeControl: '300', timeClass: 'blitz', color: 'white', result: 'loss', termination: null,
            playerRating: 500, opponentRating: 500, opponent: `seed${i}`, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'], clocks: null, rated: true,
            analysis: {
              decisions: plies.map((p) => [p, lossy && p === 6 ? 35 : 0, null]),
              events: lossy ? [{ ply: 6, majorError: true, errorLabel: 'loses-material', fen: '', played: 'c4f7', playedSan: 'Bxf7+', best: 'e1g1', bestSan: 'O-O', bestLine: '', bestWp: 55, secondWp: null, playedWp: 20, loss: 35, clock: null, opportunity: null, missed: false }] : [],
              facts: plies.map((p) => ({ ply: p, wp: 50, played: 0, best: 0 })),
            },
            importedAt: 1, updatedAt: 1, analysisKey: 'seed',
          });
        });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
  }, rows);
}

/** A copy of the answer just given, as the first play-out, so the goal starts that day. */
async function seedPlayout(page: Page) {
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('chess-trainer');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('attempts', 'readwrite');
        const store = tx.objectStore('attempts');
        const all = store.getAll();
        all.onsuccess = () => {
          const a = all.result[0];
          store.put({ ...a, uuid: 'seed-playout', exerciseId: 'playout:goal-0:6', exerciseKind: 'playout', ts: a.ts + 1000 });
        };
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
  });
}

test('Progress shows the goal for material lost to a move, from the 20 games before the first play-out', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 13, 9, 0, 0) });
  await openApp(page, '#/today');
  await page.goto('./#/practice/run?concept=tactics.double-attack');
  await solvePuzzle(page);
  await seedPlayout(page);
  // 20 games before 13 December, 10 of them losing material: 10 in 280 moves, 1.4 per 40; the goal 0.8.
  const before: [string, boolean][] = Array.from({ length: 20 }, (_, i) => [`2026-11-${String(i + 1).padStart(2, '0')}`, i < 10]);
  // Since: 3 games, one losing material: 1 in 42 moves, 1.0 per 40.
  const since: [string, boolean][] = [['2026-12-13', true], ['2026-12-14', false], ['2026-12-14', false]];
  await seedGames(page, [...before, ...since]);
  await page.clock.setSystemTime(new Date(2026, 11, 15, 9, 0, 0));
  await page.goto('./#/progress');
  await page.reload();
  const card = page.getByTestId('goals-card');
  await expect(card).toBeVisible();
  await expect(page.getByTestId('goal-loss-nums')).toHaveText('1.4 → 0.8 per 40 moves');
  await expect(page.getByTestId('goal-loss-so')).toHaveText('3 of 20 games · so far 1.0');
  await expect(page.getByTestId('goal-loss')).toHaveAttribute('data-met', 'open');
  await expect(card.getByRole('img', { name: '3 of 20 games played' })).toBeVisible();
});
