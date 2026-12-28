/**
 * ADR-101: a move clicks, a capture knocks, a right answer rises, a wrong one is one low note,
 * a wrong move taken back makes no sound, and the switch under the looks silences them all.
 */
import { expect, type Page, test } from '@playwright/test';
import { openApp, playMove } from './helpers';

// The mate in three from the pack (Lichess aEJz4), as in find-the-move.spec.ts.
const LINK = '#/try/aEJz4/5r1k-p1R3pp-4Q3-3pP3-P4n2-1P6-5qPP-6RK_w_-_-/e6e7.f2g1.h1g1.f4e2.g1h1.f8f1';
const KIND: Record<number, string> = { 520: 'move', 300: 'capture', 660: 'right', 196: 'wrong' };

// Start with the default preference only in this test, which replaces Web Audio before the app loads.
test.use({ storageState: { cookies: [], origins: [] } });

/** A silent stand-in for Web Audio that records the first note of each sound. */
async function listen(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __heard: number[] };
    w.__heard = [];
    class Param { value = 0; setValueAtTime() {} exponentialRampToValueAtTime() {} }
    class Node { connect(n: unknown) { return n; } }
    class Osc extends Node { type = 'sine'; frequency = new Param(); start() { w.__heard.push(this.frequency.value); } stop() {} }
    class Ctx { state = 'running'; currentTime = 0; destination = new Node(); createOscillator() { return new Osc(); } createGain() { return Object.assign(new Node(), { gain: new Param() }); } resume() { return Promise.resolve(); } }
    Object.defineProperty(window, 'AudioContext', { value: Ctx, configurable: true });
  });
}
const heard = async (page: Page) => (await page.evaluate(() => (window as unknown as { __heard: number[] }).__heard)).filter((hz) => hz in KIND).map((hz) => KIND[hz]);

test('moves and answers have sounds, and the switch turns them off', async ({ page }) => {
  await listen(page);
  await openApp(page, LINK);
  const solver = page.getByTestId('find-move');
  await expect(page.getByTestId('try-page')).toBeVisible();
  await playMove(page.getByTestId('try-page'), 'h7h6');
  await expect(page.getByTestId('try-page')).toContainText('Not that one.');
  await expect(solver).toHaveAttribute('data-locked', 'false');
  // The wrong move clicked, the answer was the low note, and taking it back made no sound.
  expect(await heard(page)).toEqual(['move', 'wrong']);
  await playMove(page.getByTestId('try-page'), 'f2g1');
  await expect(solver).toHaveAttribute('data-ply', '3');
  // The right move takes the rook on g1 (a knock), the rising notes, then White's king takes the queen.
  await expect.poll(() => heard(page)).toEqual(['move', 'wrong', 'capture', 'right', 'capture']);

  await page.goto('./#/progress/more/data');
  const sw = page.getByTestId('sound-switch').getByRole('switch');
  await expect(sw).toBeChecked();
  await sw.uncheck();
  // Only the address's hash changes, so the page (and what it heard) stays: start the count again.
  await page.evaluate(() => { (window as unknown as { __heard: number[] }).__heard = []; });
  await openApp(page, LINK);
  await playMove(page.getByTestId('try-page'), 'f2g1');
  await expect(solver).toHaveAttribute('data-ply', '3');
  expect(await heard(page)).toEqual([]);
  await page.goto('./#/progress/more/data');
  await expect(page.getByTestId('sound-switch').getByRole('switch')).not.toBeChecked();
});
