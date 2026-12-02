/**
 * ADR-081: "Try a move". A move is put on the board without being played; the other side's
 * best reply is shown with what the engine's line does to the material; then another move, or
 * this one for real. It took the place of the questions of ADR-071.
 */
import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { fenAfter, positionFromFen, sanOf } from '../src/chess/rules';
import { failPuzzle, openApp, playMove, solvePuzzle } from './helpers';

const PACK = new Map<string, { fen: string; moves: string }>((JSON.parse(readFileSync('public/packs/lichess-core.json', 'utf8')) as { id: string; fen: string; moves: string }[]).map((p) => [p.id, p]));

function attempts(page: Page): Promise<{ outcome: string; themes: string[]; hints: number }[]> {
  return page.evaluate(async () => {
    const out: { outcome: string; themes: string[]; hints: number }[] = [];
    for (const info of await indexedDB.databases()) {
      if (!info.name?.startsWith('chess-trainer')) continue;
      out.push(...await new Promise<{ outcome: string; themes: string[]; hints: number }[]>((resolve) => {
        const open = indexedDB.open(info.name!);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('attempts')) return resolve([]);
          const all = db.transaction('attempts').objectStore('attempts').getAll();
          all.onsuccess = () => { db.close(); resolve(all.result as { outcome: string; themes: string[]; hints: number }[]); };
        };
        open.onerror = () => resolve([]);
      }));
    }
    return out;
  });
}

/** The puzzle on screen: its line, and the position the solver moves in. */
async function onScreen(page: Page) {
  const id = (await page.getByTestId('puzzle').getAttribute('data-puzzle-id'))!;
  const p = PACK.get(id)!;
  const line = p.moves.split(' ');
  return { line, at: fenAfter(p.fen, [line[0]!]) };
}

test('offered once a position has stood thirty seconds: a move is tried, the reply and what it costs are shown, the line can be walked, and the move played counts as assisted', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 3, 9, 0, 0) });
  await openApp(page, '#/practice/run?concept=mate.in-two');
  const puzzle = page.getByTestId('puzzle');
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  // Not at once: nothing tells a person to slow down.
  await expect(page.getByTestId('steps-offer')).toHaveCount(0);
  await page.clock.runFor(31_000);
  const { line, at } = await onScreen(page);
  await expect(page.getByTestId('steps-offer')).toHaveText('Try a move');
  await page.getByTestId('steps-offer').click();
  const steps = page.getByTestId('steps');
  const board = steps.locator('.board');
  await expect(puzzle).toHaveAttribute('data-steps', 'on');
  // Two words and a board to move on: no questions, nothing explained.
  await expect(steps).toHaveAttribute('data-state', 'open');
  await expect(page.getByTestId('steps-title')).toHaveText('Try a move');
  await expect(page.getByTestId('steps-cost')).toHaveCount(0);
  await expect(board).toHaveAttribute('data-movable', /white|black/);
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // A move that is not the solution: it is not played; the reply goes on the board with what the line costs.
  const wrong = await page.evaluate(() => (window as unknown as { __wrongMove: () => string }).__wrongMove());
  await playMove(steps, wrong);
  await expect(steps).toHaveAttribute('data-tried', wrong);
  await expect(steps).toHaveAttribute('data-state', /line|over|none/, { timeout: 30_000 });
  await expect(page.getByTestId('steps-tried')).toHaveText(sanOf(positionFromFen(at), wrong));
  if ((await steps.getAttribute('data-state')) === 'line') {
    await expect(page.getByTestId('steps-title')).toHaveText(/^(White|Black) answers \S+$/);
    await expect(page.getByTestId('steps-cost')).toHaveText(/^((White|Black) (wins .+|mates)\.|No piece is lost\.|An even trade\.)$/);
    await expect(board).toHaveAttribute('data-movable', 'none');
    // The line, a move at a time, at the person's own pace.
    const moves = (await steps.getAttribute('data-line'))!.split(' ');
    if (moves.length > 1) {
      await expect(page.getByTestId('steps-line')).toHaveText('See the line');
      await page.getByTestId('steps-line').click();
      await expect(steps).toHaveAttribute('data-at', '2');
      await expect(board).toHaveAttribute('data-fen', fenAfter(at, [wrong, moves[0]!, moves[1]!]));
    }
  }
  expect(await attempts(page)).toHaveLength(0); // nothing is recorded for a move that was only tried
  await page.getByTestId('steps-again').click();
  await expect(steps).toHaveAttribute('data-state', 'open');
  await expect(board).toHaveAttribute('data-fen', at);

  // The solution's first move: the reply, then it is played for real and the puzzle goes on.
  const first = line[1]!;
  await playMove(steps, first);
  await expect(steps).toHaveAttribute('data-state', /line|over/, { timeout: 30_000 });
  const san = sanOf(positionFromFen(at), first);
  await expect(page.getByTestId('steps-play')).toHaveText(`Play ${san}`);
  await page.getByTestId('steps-play').click();
  await expect(puzzle).not.toHaveAttribute('data-steps', 'on');
  await solvePuzzle(page);
  await expect(page.getByTestId('verdict-solved')).toContainText('Solved after trying moves.');
  const rows = await attempts(page);
  expect(rows).toHaveLength(1);
  expect(rows[0]!.outcome).toBe('assisted');
  expect(rows[0]!.themes).toEqual(expect.arrayContaining(['steps', 'steps:tried:2']));
});

test('after a miss the same position can be tried move by move; what the other side would play with the move can be looked at; the miss stays as it was recorded', async ({ page }) => {
  await openApp(page, '#/practice/run?concept=mate.in-two');
  const puzzle = page.getByTestId('puzzle');
  await failPuzzle(page);
  const { at } = await onScreen(page);
  await expect(page.getByTestId('steps-after')).toHaveText('Try a move');
  await page.getByTestId('steps-after').click();
  const steps = page.getByTestId('steps');
  await expect(steps).toHaveAttribute('data-state', 'open');
  // The other side's move, were it its turn: offered where the solver is not in check.
  if (!positionFromFen(at).isCheck()) {
    await expect(page.getByTestId('steps-threat')).toHaveText(/^(White|Black)’s threat$/);
    await page.getByTestId('steps-threat').click();
    await expect(steps).toHaveAttribute('data-threat', 'true');
    await expect(steps).toHaveAttribute('data-state', /line|none/, { timeout: 30_000 });
    if ((await steps.getAttribute('data-state')) === 'line') await expect(page.getByTestId('steps-title')).toHaveText(/^(White|Black) would play \S+$/);
    await expect(page.getByTestId('steps-play')).toHaveCount(0);
    await expect(page.getByTestId('steps-again')).toHaveText('Try a move');
    await page.getByTestId('steps-again').click();
  }
  await expect(steps).toHaveAttribute('data-state', 'open');
  await expect(steps.locator('.board')).toHaveAttribute('data-fen', at);
  // Back to the position.
  await page.getByTestId('steps-close').click();
  await expect(puzzle).not.toHaveAttribute('data-steps', 'on');
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  const rows = await attempts(page);
  expect(rows).toHaveLength(1);
  expect(rows[0]!.outcome).toBe('fail');
  expect(rows[0]!.themes.filter((t) => t.startsWith('steps'))).toEqual([]);
});

test('where no help is given before an answer (a run that measures), trying a move is not offered before it', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 3, 9, 0, 0) });
  await openApp(page, '#/today/baseline');
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  await page.clock.runFor(45_000);
  await expect(page.getByTestId('steps-offer')).toHaveCount(0);
});

test('in the mix, where no hint is given, it is offered only once a position has stood a full minute (ADR-072)', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 3, 9, 0, 0) });
  await openApp(page, '#/practice/run?mode=mix');
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  await page.clock.runFor(35_000);
  await expect(page.getByTestId('steps-offer')).toHaveCount(0);
  await page.clock.runFor(30_000);
  await expect(page.getByTestId('steps-offer')).toBeVisible();
  await page.getByTestId('steps-offer').click();
  await expect(page.getByTestId('steps')).toHaveAttribute('data-state', 'open');
});
