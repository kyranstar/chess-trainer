/**
 * ADR-090: a "Find the move" link opens one shared position straight on the board. A new
 * device solves it before the welcome and then goes on from the tour's question; someone
 * already using the app gets it on its own page. Nothing is recorded either way.
 */
import { expect, type Page, test } from '@playwright/test';
import { openApp, playMove, storedAttempts } from './helpers';

// The mate in three rated 1605 from the pack (Lichess aEJz4): White's Qe7 is the setup, Black finds ...Qg1+, ...Ne2+, ...Rf1#.
const LINK = '#/try/aEJz4/5r1k-p1R3pp-4Q3-3pP3-P4n2-1P6-5qPP-6RK_w_-_-/e6e7.f2g1.h1g1.f4e2.g1h1.f8f1';

/** A new device on the stand-in account service, nobody signed in (as in accounts.spec.ts). */
async function newDevice(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('ct.fake')) localStorage.setItem('ct.fake', JSON.stringify({ signedIn: null, admins: [], blocked: [], profiles: [], copies: {}, usage: {} }));
    localStorage.setItem('ct.fake.as', 'sam@example.com');
  });
}

const overflowX = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth);

test('a new device opens a shared position on the board, solves it, and goes on from the tour question', async ({ page }) => {
  await newDevice(page);
  await page.goto(`./${LINK}`);
  const arrival = page.getByTestId('shared-arrival');
  await expect(arrival).toContainText('Black to move. Find the best move.');
  await expect(page.getByTestId('welcome')).toHaveCount(0);
  const board = arrival.locator('.board');
  await expect(board).toHaveAttribute('data-orientation', 'black');
  await expect(board).toHaveAttribute('data-movable', 'black');
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
  const start = await board.getAttribute('data-fen');
  // A wrong move stands for a moment and is taken back.
  await playMove(arrival, 'h7h6');
  await expect(arrival).toContainText('Not that one. Try another move.');
  await expect(board).toHaveAttribute('data-fen', start!);
  // The line: each right move, then the other side's reply by itself.
  const solver = page.getByTestId('find-move');
  await expect(solver).toHaveAttribute('data-locked', 'false');
  await playMove(arrival, 'f2g1');
  await expect(solver).toHaveAttribute('data-ply', '3');
  await expect(arrival).toContainText('Right. Find the next move.');
  await expect(solver).toHaveAttribute('data-locked', 'false');
  await playMove(arrival, 'f4e2');
  await expect(solver).toHaveAttribute('data-ply', '5');
  await expect(solver).toHaveAttribute('data-locked', 'false');
  await playMove(arrival, 'f8f1');
  await expect(page.getByTestId('find-move-solved')).toHaveText('Solved.');
  await page.getByTestId('find-move-next').click();
  // The tour from its question; the link is left behind.
  const step = page.getByTestId('tour-step');
  await expect(step).toHaveAttribute('data-asking', 'true');
  await expect(step).toContainText('How much chess have you played?');
  expect(await page.evaluate(() => window.location.hash)).toBe('');
  await page.getByTestId('tour-played-rules').click();
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-sign-in-later').click();
  await page.getByTestId('chesscom-skip').click();
  await expect(page.getByTestId('greeting')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('try-page')).toHaveCount(0);
});

test('a broken link opens the welcome as usual', async ({ page }) => {
  await newDevice(page);
  await page.goto('./#/try/aEJz4/5r1k-p1R3pp-4Q3-3pP3-P4n2-1P6-5qPP-6RK_w_-_-/e6e7.e6e8');
  await expect(page.getByTestId('welcome')).toBeVisible();
  await expect(page.getByTestId('shared-arrival')).toHaveCount(0);
});

test('someone using the app gets the position on its own page, unrecorded, and goes back to Today', async ({ page }) => {
  await openApp(page, LINK);
  const tryPage = page.getByTestId('try-page');
  await expect(tryPage).toContainText('Black to move. Find the best move.');
  // The answer, one move at a time.
  for (let i = 0; i < 3; i++) {
    await expect(page.getByTestId('find-move-show')).toBeEnabled();
    await page.getByTestId('find-move-show').click();
  }
  await expect(page.getByTestId('find-move-solved')).toHaveText('Solved.');
  await page.getByTestId('find-move-next').click();
  await expect(page.getByTestId('try-page')).toHaveCount(0);
  expect(await page.evaluate(() => window.location.hash)).toBe('#/today');
  expect(await storedAttempts(page)).toEqual([]);
});

test('a solved position is sent on with a mark per move and the same link (ADR-099)', async ({ page }) => {
  await newDevice(page);
  await page.addInitScript(() => {
    const w = window as unknown as { __shared: ShareData[] };
    w.__shared = [];
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d: ShareData) => void w.__shared.push({ title: d.title, text: d.text }) });
  });
  await page.goto(`./${LINK}`);
  const arrival = page.getByTestId('shared-arrival');
  const solver = page.getByTestId('find-move');
  await expect(page.getByTestId('find-move-send')).toHaveCount(0);
  await playMove(arrival, 'h7h6');
  await expect(arrival).toContainText('Not that one. Try another move.');
  await expect(solver).toHaveAttribute('data-locked', 'false');
  await playMove(arrival, 'f2g1');
  await expect(solver).toHaveAttribute('data-ply', '3');
  await expect(solver).toHaveAttribute('data-locked', 'false');
  await playMove(arrival, 'f4e2');
  await expect(solver).toHaveAttribute('data-ply', '5');
  await expect(solver).toHaveAttribute('data-locked', 'false');
  await page.getByTestId('find-move-show').click();
  await expect(page.getByTestId('find-move-solved')).toHaveText('Solved.');
  await page.getByTestId('find-move-send').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __shared: ShareData[] }).__shared.length)).toBe(1);
  const sent = await page.evaluate(() => (window as unknown as { __shared: ShareData[] }).__shared[0]!);
  const lines = sent.text!.split('\n');
  expect(lines.slice(0, 2)).toEqual(['Chess Trainer · Find the move', '🟨🟩⬛']);
  expect(lines[2]!.endsWith(LINK)).toBe(true);
  // "Continue" is still the way on.
  await page.getByTestId('find-move-next').click();
  await expect(page.getByTestId('tour-step')).toHaveAttribute('data-asking', 'true');
});
