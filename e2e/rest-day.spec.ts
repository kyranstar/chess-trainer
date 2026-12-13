/**
 * ADR-092: a rest day for each week trained. Seven days trained in a run earn one, held up to
 * two; a whole missed day uses one by itself, keeps the run going and counts nothing.
 */
import { expect, type Page, test } from '@playwright/test';
import { openApp } from './helpers';

/** Finished days, written as the app writes them, so the run of days reads them as trained. */
async function seedDoneDays(page: Page, dates: string[]) {
  await page.evaluate(async (rows) => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('chess-trainer');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('sessions', 'readwrite');
        const store = tx.objectStore('sessions');
        for (const date of rows) {
          const at = new Date(`${date}T19:00:00`).getTime();
          store.put({ id: `seed-${date}`, kind: 'study', date, createdAt: at, updatedAt: at, budgetMin: 15, plannerVersion: 'seed', status: 'done', blocks: [] });
        }
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
  }, dates);
}

async function at(page: Page, time: Date) {
  await page.clock.setSystemTime(time);
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
}

test('seven days trained earn a rest day, a missed day uses it and the run goes on, a second missed day ends it', async ({ page }) => {
  // Monday 7 December 2026, morning: the week before was trained every day.
  await page.clock.install({ time: new Date(2026, 11, 7, 8, 0, 0) });
  await openApp(page, '#/today');
  await seedDoneDays(page, ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  await at(page, new Date(2026, 11, 7, 8, 0, 0));
  const streak = page.getByTestId('streak');
  await expect(streak).toHaveAttribute('data-current', '7');
  await expect(streak).toHaveAttribute('data-rest', '1');
  await expect(page.getByTestId('streak-rest')).toHaveText('· 1 rest day');
  await expect(page.locator('.week-day.is-rest')).toHaveCount(0);

  // Monday not trained, Tuesday trained: Wednesday morning the run is 8, Monday ringed as the rest.
  await seedDoneDays(page, ['2026-12-08']);
  await at(page, new Date(2026, 11, 9, 8, 0, 0));
  await expect(streak).toHaveAttribute('data-current', '8');
  await expect(streak).toContainText('8 days in a row');
  await expect(streak).toHaveAttribute('data-rest', '0');
  await expect(page.getByTestId('streak-rest')).toHaveCount(0);
  await expect(page.locator('.week-day.is-rest')).toHaveCount(1);
  await expect(page.locator('.week-day.is-rest')).toHaveText('M');
  await expect(page.locator('.week-day.is-done')).toHaveCount(1);
  await expect(page.getByTestId('week')).toHaveAttribute('aria-label', /Monday a rest day/);

  // Wednesday and Thursday missed with no rest held: Friday the run is over.
  await at(page, new Date(2026, 11, 11, 8, 0, 0));
  await expect(streak).toHaveAttribute('data-current', '0');
  await expect(streak).toContainText('Start a new run today');
});
