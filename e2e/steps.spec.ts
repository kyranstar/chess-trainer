/**
 * ADR-071: "Step by step", a way to look at a position before moving. Three steps whose
 * answers the app checks on the board: their move (what it attacks, what it left
 * unprotected), your checks and captures (how many), your move and their reply.
 */
import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { fenAfter, legalDests, positionFromFen, sanOf } from '../src/chess/rules';
import { checksAndCaptures, whatMoveChanged } from '../src/chess/steps';
import { failPuzzle, openApp, playMove, solvePuzzle } from './helpers';

const PACK = new Map<string, { fen: string; moves: string }>((JSON.parse(readFileSync('public/packs/lichess-core.json', 'utf8')) as { id: string; fen: string; moves: string }[]).map((p) => [p.id, p]));
const count = (n: number) => (n >= 4 ? '4plus' : String(n));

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

/** The puzzle on screen, with what the board says about it. */
async function onScreen(page: Page) {
  const id = (await page.getByTestId('puzzle').getAttribute('data-puzzle-id'))!;
  const p = PACK.get(id)!;
  const line = p.moves.split(' ');
  const at = fenAfter(p.fen, [line[0]!]);
  return { line, at, change: whatMoveChanged(p.fen, line[0]!), forcing: checksAndCaptures(at) };
}

test('offered once a position has stood thirty seconds: three steps, each answer checked on the board, then the move is played and counts as assisted', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 3, 9, 0, 0) });
  await openApp(page, '#/practice/run?concept=mate.in-two');
  const puzzle = page.getByTestId('puzzle');
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  // Not at once: nothing tells a person to slow down; the steps are for a position that is not giving way.
  await expect(page.getByTestId('steps-offer')).toHaveCount(0);
  await page.clock.runFor(31_000);
  const { line, at, change, forcing } = await onScreen(page);
  await page.getByTestId('steps-offer').click();
  const steps = page.getByTestId('steps');
  const board = steps.locator('.board');
  await expect(puzzle).toHaveAttribute('data-steps', 'on');
  await expect(page.locator('.sbs-item')).toHaveText([/Their move/, 'Your checks and captures', 'Your move, then their reply']);

  // 1. Their move: what it attacks, and what it left unprotected.
  await expect(steps).toHaveAttribute('data-step', 'attack');
  await expect(page.getByTestId('steps-question')).toContainText(`played ${change.san}. Does it attack something of yours?`);
  await expect(board).toHaveAttribute('data-movable', 'none');
  await page.getByTestId(`steps-say-${change.attacks.length ? 'yes' : 'no'}`).click();
  await expect(page.getByTestId('steps-fact-attack')).toHaveAttribute('data-ok', 'true');
  await expect(steps).toHaveAttribute('data-step', 'guard');
  await expect(page.getByTestId('steps-question')).toHaveText('Did it leave something of theirs unprotected?');
  await page.getByTestId(`steps-say-${change.unguarded.length ? 'yes' : 'no'}`).click();
  await expect(page.getByTestId('step-1')).toHaveAttribute('data-state', 'done');
  await expect(page.getByTestId('steps-sum-1')).toContainText(change.unguarded.length ? `left the ${change.unguarded[0]!.role} on ${change.unguarded[0]!.square}` : 'left nothing unprotected');

  // 2. Your checks and captures: counted, then shown as arrows.
  await expect(steps).toHaveAttribute('data-step', 'checks');
  await page.getByTestId(`steps-say-${count(forcing.checks.length)}`).click();
  await expect(page.getByTestId('steps-fact-checks')).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('steps-fact-checks')).toContainText(forcing.checks.length ? forcing.checks.map((m) => m.san).join(', ') : 'No checks.');
  await expect(board).toHaveAttribute('data-arrows', forcing.checks.map((m) => `you:${m.uci}`).join(' '));
  await expect(steps).toHaveAttribute('data-step', 'captures');
  await page.getByTestId(`steps-say-${count(forcing.captures.length)}`).click();
  await expect(page.getByTestId('step-2')).toHaveAttribute('data-state', 'done');
  await expect(board).toHaveAttribute('data-arrows', forcing.captures.map((m) => `other:${m.uci}`).join(' '));

  // 3. The move is chosen, not played; the other side's reply is played by the person, and the reply is shown.
  await expect(steps).toHaveAttribute('data-step', 'move');
  const san = sanOf(positionFromFen(at), line[1]!);
  await playMove(page, line[1]!);
  await expect(steps).toHaveAttribute('data-step', 'predict');
  await expect(page.getByTestId('steps-question')).toContainText(`You chose ${san}. Now play`);
  await expect(page.getByTestId('steps-play')).toHaveCount(0);
  await playMove(page, line[2]!);
  const reply = page.getByTestId('steps-reply');
  await expect(reply).toHaveAttribute('data-ok', 'true');
  await expect(reply).toContainText(`You chose ${san}. The engine plays`);
  await expect(reply).toContainText('too.');
  await expect(board).toHaveAttribute('data-arrows', `best:${line[2]}`);
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  // How far the further question is: said once, under the reply, with the question furthest from it.
  await expect(steps).toHaveAttribute('data-further', 'false');
  await expect(page.getByTestId('steps-next')).toContainText('A further question opens when each of the four above is right 8 of the last 10 times.');
  await expect(page.getByTestId('steps-next')).toContainText(/Furthest from it: .+, 1 of 1\./);
  await expect(page.getByTestId('steps-play')).toHaveText(`Play ${san}`);
  expect(await attempts(page)).toHaveLength(0); // nothing is recorded until the move is played for real
  await page.getByTestId('steps-play').click();

  // The move is played into the puzzle, which goes on as usual and says how it stands.
  await expect(puzzle).not.toHaveAttribute('data-steps', 'on');
  await expect(page.locator('.ask-meta')).toHaveText('Step by step: counts as assisted.');
  await solvePuzzle(page);
  await expect(page.getByTestId('verdict-solved')).toContainText('Solved step by step: assisted.');
  const rows = await attempts(page);
  expect(rows).toHaveLength(1);
  expect(rows[0]!.outcome).toBe('assisted');
  expect(rows[0]!.themes).toEqual(expect.arrayContaining(['steps', 'steps:attack:ok', 'steps:guard:ok', 'steps:checks:ok', 'steps:captures:ok', 'steps:reply:ok']));
});

test('after a miss the same position can be gone through step by step; the miss stays as it was recorded, and a wrong answer is told plainly', async ({ page }) => {
  await openApp(page, '#/practice/run?concept=mate.in-two');
  const puzzle = page.getByTestId('puzzle');
  await failPuzzle(page);
  const { change, forcing } = await onScreen(page);
  await page.getByTestId('steps-after').click();
  const steps = page.getByTestId('steps');
  await expect(steps).toHaveAttribute('data-step', 'attack');
  // The opposite of what the board says: told as the fact, with no tick.
  await page.getByTestId(`steps-say-${change.attacks.length ? 'no' : 'yes'}`).click();
  await expect(page.getByTestId('steps-fact-attack')).toHaveAttribute('data-ok', 'false');
  await expect(page.getByTestId('steps-fact-attack')).toContainText(change.attacks.length ? /It (attacks|is check)/ : 'It attacks nothing unprotected, and nothing worth more than the attacker.');
  await page.getByTestId(`steps-say-${change.unguarded.length ? 'yes' : 'no'}`).click();
  await page.getByTestId(`steps-say-${count(forcing.checks.length + 1)}`).click();
  await expect(page.getByTestId('steps-fact-checks')).toHaveAttribute('data-ok', forcing.checks.length >= 4 ? 'true' : 'false');
  await page.getByTestId(`steps-say-${count(forcing.captures.length)}`).click();
  // A move that is not the solution: the reply is asked of the engine on the device, and another move can be chosen.
  await expect(steps).toHaveAttribute('data-step', 'move');
  const wrong = await page.evaluate(() => (window as unknown as { __wrongMove: () => string }).__wrongMove());
  await playMove(page, wrong);
  await expect(steps).toHaveAttribute('data-step', 'predict');
  const after = (await steps.locator('.board').getAttribute('data-fen'))!;
  const [from, tos] = [...legalDests(positionFromFen(after))][0]!;
  await playMove(page, `${from}${tos[0]}`);
  await expect(page.getByTestId('steps-reply')).toContainText(/The engine (plays|did not answer)/, { timeout: 30_000 });
  await expect(page.getByTestId('steps-close')).toHaveCount(0);
  await page.getByTestId('steps-again').click();
  await expect(steps).toHaveAttribute('data-step', 'move');
  await expect(steps.locator('.board')).toHaveAttribute('data-movable', /white|black/);
  // Back to the position without the steps.
  await page.getByTestId('steps-close').click();
  await expect(puzzle).not.toHaveAttribute('data-steps', 'on');
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  const rows = await attempts(page);
  expect(rows).toHaveLength(1);
  expect(rows[0]!.outcome).toBe('fail');
  expect(rows[0]!.themes.filter((t) => t.startsWith('steps'))).toEqual([]);
});

test('where no help is given before an answer (a run that measures), the steps are not offered before it', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 3, 9, 0, 0) });
  await openApp(page, '#/today/baseline');
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  await page.clock.runFor(45_000);
  await expect(page.getByTestId('steps-offer')).toHaveCount(0);
});

/** Writes the record of step answers as it would stand after `right` right answers out of ten to each first question. */
async function seedAnswers(page: Page, right: number) {
  await page.evaluate(async (right) => {
    const value = ['attack', 'guard', 'checks', 'captures'].flatMap((q) => Array.from({ length: 10 }, (_, i) => [q, i < right ? 1 : 0, 1000 + i]));
    for (const info of await indexedDB.databases()) {
      if (!info.name?.startsWith('chess-trainer')) continue;
      await new Promise<void>((resolve) => {
        const open = indexedDB.open(info.name!);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('meta')) { db.close(); return resolve(); }
          const tx = db.transaction('meta', 'readwrite');
          tx.objectStore('meta').put({ key: 'steps.answers', value });
          tx.oncomplete = () => { db.close(); resolve(); };
        };
        open.onerror = () => resolve();
      });
    }
  }, right);
}

test('a further question opens once each of the four is right 8 of the last 10 times: what the move chosen leaves unprotected (ADR-072)', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 3, 9, 0, 0) });
  await openApp(page, '#/today');
  // Seven of ten is not enough: the steps are as before.
  await seedAnswers(page, 7);
  await page.goto('./#/practice/run?concept=mate.in-two');
  await page.reload();
  const puzzle = page.getByTestId('puzzle');
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  await page.clock.runFor(31_000);
  await page.getByTestId('steps-offer').click();
  await expect(page.getByTestId('steps')).toHaveAttribute('data-further', 'false');
  await page.getByTestId('steps-close').click();

  // Eight of ten for each: the next position asks one more question, of the move chosen.
  await seedAnswers(page, 8);
  await page.getByTestId('skip').click();
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  await page.clock.runFor(31_000);
  const { line, at, change, forcing } = await onScreen(page);
  await page.getByTestId('steps-offer').click();
  const steps = page.getByTestId('steps');
  await expect(steps).toHaveAttribute('data-further', 'true');
  await page.getByTestId(`steps-say-${change.attacks.length ? 'yes' : 'no'}`).click();
  await page.getByTestId(`steps-say-${change.unguarded.length ? 'yes' : 'no'}`).click();
  await page.getByTestId(`steps-say-${count(forcing.checks.length)}`).click();
  await page.getByTestId(`steps-say-${count(forcing.captures.length)}`).click();
  await expect(steps).toHaveAttribute('data-step', 'move');
  const san = sanOf(positionFromFen(at), line[1]!);
  const left = whatMoveChanged(at, line[1]!).unguarded;
  await playMove(page, line[1]!);
  await expect(steps).toHaveAttribute('data-step', 'own');
  await expect(page.getByTestId('steps-question')).toHaveText(`You chose ${san}. Does it leave something of yours unprotected?`);
  await expect(steps.locator('.board')).toHaveAttribute('data-movable', 'none');
  await page.getByTestId(`steps-say-${left.length ? 'yes' : 'no'}`).click();
  await expect(page.getByTestId('steps-fact-own')).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('steps-fact-own')).toContainText(left.length ? `${san} no longer protects your ${left[0]!.role} on ${left[0]!.square}` : `${san} leaves nothing of yours unprotected.`);
  await expect(steps).toHaveAttribute('data-step', 'predict');
  await playMove(page, line[2]!);
  await expect(page.getByTestId('steps-reply')).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('steps-next')).toHaveCount(0);
  await page.getByTestId('steps-play').click();
  await solvePuzzle(page);
  const rows = (await attempts(page)).filter((a) => a.outcome === 'assisted');
  expect(rows).toHaveLength(1);
  expect(rows[0]!.themes).toEqual(expect.arrayContaining(['steps:own:ok', 'steps:reply:ok']));
});

test('in the mix, where no hint is given, the steps are offered only once a position has stood a full minute (ADR-072)', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 3, 9, 0, 0) });
  await openApp(page, '#/practice/run?mode=mix');
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  await page.clock.runFor(35_000);
  await expect(page.getByTestId('steps-offer')).toHaveCount(0);
  await page.clock.runFor(30_000);
  await expect(page.getByTestId('steps-offer')).toBeVisible();
  await page.getByTestId('steps-offer').click();
  await expect(page.getByTestId('steps')).toHaveAttribute('data-step', 'attack');
});
