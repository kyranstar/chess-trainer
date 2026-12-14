import { expect, type Locator, type Page } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';

/** The moves that can be played in a position (no promotions), each with its notation, for tests that try a move of their own. */
export function movesIn(fen: string): { uci: string; san: string }[] {
  const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const out: { uci: string; san: string }[] = [];
  for (const [from, tos] of chessgroundDests(pos)) {
    for (const to of tos) {
      const move = parseUci(`${from}${to}`);
      // A pawn reaching the last rank needs its piece, and the king onto its rook is castling written twice: neither is tried here.
      if (!move || !pos.isLegal(move) || (pos.board.get((move as { from: number }).from)?.role === 'king' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) > 1)) continue;
      out.push({ uci: `${from}${to}`, san: makeSan(pos, move) });
    }
  }
  return out;
}

/** Waits until the first-run pack install has finished and the app is usable. */
export async function openApp(page: Page, path = '#/today') {
  await page.goto(`./${path}`);
  await expect(page.getByTestId('app')).toHaveAttribute('data-pack', 'installed', { timeout: 30_000 });
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
}

function squareOffset(size: { width: number; height: number }, square: string, orientation: string) {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  return { x: ((col + 0.5) * size.width) / 8, y: ((row + 0.5) * size.height) / 8 };
}

/**
 * Plays a move on the real board by tapping the origin and destination squares. Positions
 * are relative to the board element, so Playwright scrolls it into view, waits for the
 * layout to settle and refuses to click through anything covering it.
 */
export async function playMove(scope: Page | Locator, uci: string) {
  const board = scope.locator('.board').first();
  await expect(board).not.toHaveAttribute('data-movable', 'none');
  // Centre the board, then let the page deliver its scroll event before tapping: the board
  // library refreshes its cached position on scroll, as it does for a real finger.
  await board.evaluate((el) => {
    el.scrollIntoView({ block: 'center' });
    return new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  const box = (await board.boundingBox())!;
  const orientation = (await board.getAttribute('data-orientation'))!;
  await board.click({ position: squareOffset(box, uci.slice(0, 2), orientation) });
  await board.click({ position: squareOffset(box, uci.slice(2, 4), orientation) });
  if (uci.length === 5) {
    const name = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[uci[4] as 'q']!;
    const page = 'page' in scope ? scope.page() : scope;
    // A lost tap leaves no dialog to click. Give up after a few seconds instead of waiting out
    // the whole test, so that playUntilAccepted can tap again as it does for any other move
    // (seen once in three full runs on 15 November; 24 promotions tapped right after a reply
    // in a probe on both browsers lost none).
    await page.getByRole('button', { name: `Promote to ${name}` }).click({ timeout: 5_000 });
  }
}

/**
 * Plays `expected` and waits until the app has moved on (the expected-move attribute changes
 * or `done()` is true). If a tap was lost (slow machine, animation in progress) it taps again,
 * but only after re-checking that the app is still waiting for the same move.
 */
export async function playUntilAccepted(page: Page, holder: Locator, expected: string, done: () => Promise<boolean>) {
  let first = true;
  await expect(async () => {
    if (await done()) return;
    if ((await holder.getAttribute('data-expected')) !== expected) return;
    if (first || (await holder.locator('.board').getAttribute('data-movable')) !== 'none') {
      first = false;
      await playMove(page, expected);
    }
    await page.waitForTimeout(250);
    expect((await done()) || (await holder.getAttribute('data-expected')) !== expected).toBeTruthy();
  }).toPass({ timeout: 30_000 });
}

/** Solves the puzzle on screen by playing each expected move the app is waiting for. */
export async function solvePuzzle(page: Page) {
  const puzzle = page.getByTestId('puzzle');
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  // After a wrong move the board shows what it leads to; "Try again" puts the position back.
  if (await page.getByTestId('try-again').isVisible()) await page.getByTestId('try-again').click();
  const done = async () => (await puzzle.getAttribute('data-phase')) !== 'solving';
  for (let i = 0; i < 8; i++) {
    if (await done()) break;
    const expected = await puzzle.getAttribute('data-expected');
    if (!expected) break;
    await playUntilAccepted(page, puzzle, expected, done);
  }
  await expect(puzzle).toHaveAttribute('data-phase', 'solved');
}

/** Plays a legal move that is not the solution (a king step if nothing else is found). */
export async function failPuzzle(page: Page) {
  const puzzle = page.getByTestId('puzzle');
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  const wrong = await page.evaluate(() => (window as unknown as { __wrongMove: () => string }).__wrongMove());
  await playMove(page, wrong);
  await expect(page.getByTestId('verdict-wrong')).toBeVisible();
}

/** Writes lesson events into the app's database (as if those lessons and tests had been done), then reloads. */
export async function seedLessonEvents(page: Page, events: { conceptId: string; lessonId: string | null; type: string; ts: number }[]) {
  await page.evaluate(async (rows) => {
    // The guest's database is "chess-trainer"; after the tour it can have a name of its own: the one that holds lesson events.
    const names = (await indexedDB.databases()).map((d) => d.name ?? '').filter((n) => n.startsWith('chess-trainer'));
    for (const name of names) {
      const done = await new Promise<boolean>((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('lessonEvents')) { db.close(); return resolve(false); }
          const tx = db.transaction('lessonEvents', 'readwrite');
          const store = tx.objectStore('lessonEvents');
          rows.forEach((r, i) => store.put({ uuid: `seed-${i}-${r.conceptId}-${r.type}`, deviceId: 'seed', tzOffsetMin: 0, url: null, ...r }));
          tx.oncomplete = () => { db.close(); resolve(true); };
          tx.onerror = () => reject(tx.error);
        };
      });
      if (done) return;
    }
    throw new Error(`no database with lesson events among ${names.join(', ')}`);
  }, events);
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
}

/** The attempts stored in the guest's database. */
export async function storedAttempts(page: Page): Promise<{ exerciseId: string; exerciseKind: string; outcome: string; named?: boolean; rating: number | null; conceptId: string | null; context: string; ts: number; sessionId: string | null }[]> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('chess-trainer');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const all = open.result.transaction('attempts').objectStore('attempts').getAll();
      all.onsuccess = () => { open.result.close(); resolve(all.result); };
    };
  }));
}

/**
 * Plays the day's play-out (ADR-086) or opening run (ADR-087) on screen through to its Next button,
 * with the first legal move in each position: a stop is answered with one more move, then Next.
 * The other side's moves are the app's own. Returns how the run ended (the section's data-phase).
 */
export async function playThrough(page: Page, kind: 'playout' | 'opening-run'): Promise<string> {
  const run = page.getByTestId(kind);
  const prefix = kind === 'playout' ? 'playout' : 'orun';
  const next = page.getByTestId(`${prefix}-next`);
  const retry = page.getByTestId(`${prefix}-try`);
  const board = run.locator('.board').first();
  await expect(run).toBeVisible();
  for (let i = 0; i < 40; i++) {
    if (await next.isVisible()) {
      const phase = (await run.getAttribute('data-phase'))!;
      await expect(next).toBeEnabled({ timeout: 10_000 });
      await next.click();
      return phase;
    }
    if (await retry.isVisible()) {
      await expect(retry).toBeEnabled({ timeout: 10_000 });
      await retry.click();
      await expect(retry).toBeHidden();
      continue;
    }
    if ((await board.getAttribute('data-movable')) !== 'none') {
      const fen = (await board.getAttribute('data-fen'))!;
      const move = movesIn(fen)[0]!;
      await playMove(page, move.uci);
      // Wait for the move to be taken (the position changes, or the run stops on it) before looking again.
      await expect(board).not.toHaveAttribute('data-fen', fen, { timeout: 10_000 }).catch(() => undefined);
    }
    await page.waitForTimeout(400);
  }
  throw new Error(`${kind} did not reach its Next button`);
}

/** The kinds of turn the day's practice can put on screen, each by its test id, waiting for an answer. */
export const PRACTICE_TURN = '[data-testid=puzzle][data-phase=solving],[data-testid=sense-drill][data-phase=ask],[data-testid=own-drill][data-done=false],[data-testid=own-move][data-phase=move],[data-testid=playout][data-phase=play],[data-testid=opening-run][data-phase=play]';

/** The day's practice is over: its one harder position at the end, a later part, or the day's summary (ADR-102). */
export const PRACTICE_OVER = '[data-testid=session-run][data-stretch=true],[data-testid=session-run]:not([data-block=apply]),[data-testid=summary]';

/**
 * Answers the day's practice turn by turn until a turn of kind `want` is on screen (left unanswered),
 * or `max` turns have gone. Puzzles are solved, questions of sense answered "no", missed moves played,
 * his own move given the first legal move, play-outs and opening runs played through.
 * Returns the kinds seen, in order, the last being `want` if it came, or 'over' if the practice ended first.
 */
export async function practiceUntil(page: Page, want: string, max = 10): Promise<string[]> {
  const turn = page.locator(PRACTICE_TURN).first();
  const over = page.locator(PRACTICE_OVER).first();
  const seen: string[] = [];
  for (let i = 0; i < max; i++) {
    await expect(turn.or(over).first()).toBeVisible({ timeout: 30_000 });
    if (await over.isVisible()) {
      seen.push('over');
      return seen;
    }
    const kind = (await turn.getAttribute('data-testid'))!;
    seen.push(kind);
    if (kind === want) return seen;
    if (kind === 'puzzle') {
      await solvePuzzle(page);
      await page.getByTestId('next').click();
    } else if (kind === 'sense-drill') {
      await page.getByTestId('sense-no').click();
      await expect(page.getByTestId('sense-verdict')).toBeVisible();
      await page.getByTestId('sense-next').click();
    } else if (kind === 'own-drill') {
      const drill = page.getByTestId('own-drill');
      await playMove(page, (await drill.getAttribute('data-expected'))!);
      await expect(drill).toHaveAttribute('data-done', 'true');
      await page.getByTestId('own-next').click();
    } else if (kind === 'own-move') {
      const own = page.getByTestId('own-move');
      await playMove(page, movesIn((await own.getAttribute('data-fen'))!)[0]!.uci);
      const noReply = page.getByTestId('own-move-no-reply');
      await expect(async () => {
        if (await noReply.isVisible()) await noReply.click();
        await expect(own).toHaveAttribute('data-phase', 'done', { timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      await page.getByTestId('own-move-next').click();
    } else {
      await playThrough(page, kind as 'playout' | 'opening-run');
    }
  }
  return seen;
}
