import { expect, type Page, test } from '@playwright/test';
import { failPuzzle, openApp, playMove } from './helpers';

/**
 * The way in and accounts (ADR-063, opened to anyone by ADR-066) on the stand-in account
 * service (src/account/fake.ts): the build under test has no Firebase config, and the fake is
 * switched on by writing `ct.fake`.
 */
const ADMIN = 'owner@example.com';
const SAM = 'sam@example.com';
const EVE = 'eve@example.com';
function state(extra: Record<string, unknown> = {}) {
  return { signedIn: null, admins: [ADMIN], blocked: [EVE], profiles: [], copies: {}, usage: {}, ...extra };
}
const profileOf = (email: string, name: string) => ({ uid: `fake-${email}`, email, name, chesscom: null, createdAt: 1, lastSeenAt: Date.UTC(2026, 10, 19), appVersion: 't', onboarded: true, copyAt: null });
/**
 * Sets the fake "server" once per browser (a reload keeps what the app wrote) and who
 * "Continue with Google" signs in as ('' makes the sign-in fail, as a closed popup does).
 * `tourDone`: the device has been through the tour, so it opens on the welcome screen alone.
 */
async function fakeAccounts(page: Page, as: string, opts: { state?: Record<string, unknown>; tourDone?: boolean } = {}) {
  await page.addInitScript(([s, a, done]) => {
    if (!localStorage.getItem('ct.fake')) {
      localStorage.setItem('ct.fake', s as string);
      if (done) localStorage.setItem('ct.tour', '1');
    }
    localStorage.setItem('ct.fake.as', a as string);
  }, [JSON.stringify(opts.state ?? state()), as, opts.tourDone ?? false] as const);
}
async function mockChessCom(page: Page) {
  await page.route('**/api.chess.com/pub/player/samplays', (r) => r.fulfill({ json: { username: 'samplays', name: 'Sam P', avatar: undefined } }));
  await page.route('**/api.chess.com/pub/player/samplays/stats', (r) => r.fulfill({ json: { chess_rapid: { last: { rating: 900 } }, chess_blitz: { last: { rating: 850 } } } }));
  await page.route('**/api.chess.com/pub/player/nobody-here', (r) => r.fulfill({ status: 404, json: { code: 0, message: 'not found' } }));
  await page.route('**/api.chess.com/pub/player/samplays/games/archives', (r) => r.fulfill({ json: { archives: [] } }));
}
/** "I have an account" on the welcome screen. */
async function signIn(page: Page) {
  await page.goto('./#/today');
  await page.getByTestId('tour-have-account').click();
}
/** A new device taken through the tour to Today, as a guest. */
async function tourToToday(page: Page) {
  await page.goto('./');
  await page.getByTestId('tour-try').click();
  await playMove(page.getByTestId('tour-step'), 'e2e8');
  await expect(page.getByTestId('tour-solved')).toBeVisible();
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-played-rules').click();
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-sign-in-later').click();
  await page.getByTestId('chesscom-skip').click();
  await openApp(page, '#/today');
}
/** How many answers are recorded on this device, across every database of the app. */
function attemptsOnDevice(page: Page): Promise<number> {
  return page.evaluate(async () => {
    let n = 0;
    for (const info of await indexedDB.databases()) {
      if (!info.name?.startsWith('chess-trainer')) continue;
      n += await new Promise<number>((resolve) => {
        const open = indexedDB.open(info.name!);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('attempts')) return resolve(0);
          const count = db.transaction('attempts').objectStore('attempts').count();
          count.onsuccess = () => {
            db.close();
            resolve(count.result);
          };
        };
        open.onerror = () => resolve(0);
      });
    }
    return n;
  });
}
/** Makes the page report itself hidden, as when the app is sent to the background: the copy is sent then. */
async function hide(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

const overflowX = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth);

test('a new device: a movable board in two taps, the mate, a day, Chess.com skipped, Today as a guest', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await page.goto('./');
  await expect(page.getByTestId('welcome')).toContainText('Chess Trainer');
  // What the app does for a person, before what is in it (ADR-069).
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Get better at chess in ten minutes a day.');
  await expect(page.locator('.welcome-three li')).toHaveText(['Learna short lesson', 'Practiseat your level', 'Improvein your real games']);
  await expect(page.getByTestId('welcome')).toContainText('No account needed');
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
  // Tap one: the position. Tap two and three are the move itself.
  await page.getByTestId('tour-try').click();
  const step = page.getByTestId('tour-step');
  await expect(step).toHaveAttribute('data-step', '2');
  await expect(step).toContainText('Checkmate in one');
  await expect(step.locator('.board')).toHaveAttribute('data-movable', 'white');
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
  await playMove(step, 'e2e8');
  await expect(page.getByTestId('tour-solved')).toHaveText('Checkmate.');
  await page.getByTestId('tour-continue').click();
  // One question, three answers, each with what follows from it (ADR-067).
  await expect(step).toHaveAttribute('data-asking', 'true');
  await expect(step).toContainText('How much chess have you played?');
  await expect(page.getByTestId('tour-played-new')).toHaveText('None, or almost none');
  await expect(page.getByTestId('tour-played-often')).toBeVisible();
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
  await page.getByTestId('tour-played-rules').click();
  await expect(step).toHaveAttribute('data-step', '3');
  await expect(step).toContainText('Learn');
  await expect(step).toContainText('Practise');
  await expect(step).toContainText('Test');
  await page.getByTestId('tour-continue').click();
  // The one thing asked for on the way in: to sign in, as the screen's main button, with a way past it (ADR-068).
  await expect(step).toHaveAttribute('data-step', '4');
  await expect(step).toContainText('Keep your progress');
  await expect(page.getByTestId('tour-sign-in')).toHaveText('Continue with Google');
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
  await page.getByTestId('tour-sign-in-later').click();
  await expect(step).toHaveAttribute('data-step', '4');
  await expect(step).toContainText('Where do you play?');
  await page.getByTestId('chesscom-skip').click();
  await openApp(page, '#/today');
  await expect(page.getByTestId('greeting')).toHaveText(/^Good (morning|afternoon|evening)$/);
  // Nobody was asked to sign in on the way, and nothing was recorded by the tour.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ct.fake')!).signedIn)).toBeNull();
  expect(await attemptsOnDevice(page)).toBe(0);
  // The tour does not come back.
  await page.reload();
  await expect(page.getByTestId('greeting')).toBeVisible();
  await expect(page.getByTestId('welcome')).toHaveCount(0);
});

test('someone new to chess: the tour asks once, the rules are the first lessons and are learned by moving the pieces, and no position is asked until then (ADR-067, ADR-079)', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await page.goto('./');
  await page.getByTestId('tour-try').click();
  // The mate in one is no task for someone who does not know the moves: the answer can be shown at once.
  await page.getByTestId('tour-show').click();
  await expect(page.getByTestId('tour-solved')).toBeVisible();
  await page.getByTestId('tour-continue').click();
  const step = page.getByTestId('tour-step');
  await expect(step.locator('.tour-dots')).toHaveAttribute('aria-label', 'Step 2 of 5');
  await page.getByTestId('tour-played-new').click();
  await expect(step).toHaveAttribute('data-step', '3');
  await expect(step.locator('.tour-dots')).toHaveAttribute('aria-label', 'Step 3 of 4');
  // Signing in is asked of everyone; Chess.com is not asked of someone who has not played: the tour ends after it.
  await page.getByTestId('tour-continue').click();
  await expect(step.locator('.tour-dots')).toHaveAttribute('aria-label', 'Step 4 of 4');
  await page.getByTestId('tour-sign-in-later').click();
  await openApp(page, '#/today');
  await expect(page.getByTestId('block-learn')).toContainText('The king, rook, bishop and queen');
  await expect(page.getByTestId('block-apply')).toContainText('after the rules');
  await expect(page.getByTestId('block-test')).toContainText('after the rules');
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
  // Learn opens on the rules.
  await page.goto('./#/learn');
  await expect(page.locator('.concept-group h2').first()).toHaveText('The rules');
  await expect(page.getByTestId('learn-next')).toBeVisible();
  await expect(page.locator('.up-next')).toContainText('The king, rook, bishop and queen');
  await expect(page.getByTestId('learn-counts')).toContainText('of 29 learned');

  // The day: the rules, each learned by making the move on the board (ADR-079).
  await page.goto('./#/today');
  await expect(page.getByTestId('today-line')).toHaveCount(0);
  await page.getByTestId('start-session').click();
  const run = page.getByTestId('session-run');
  await expect(run).toHaveAttribute('data-block', 'learn');
  const lesson = page.getByTestId('hand-lesson');
  await expect(lesson).toContainText('King, rook, bishop, queen');
  await expect(lesson).toContainText('The king moves one square in any direction.');
  await expect(page.getByTestId('lesson-source')).toHaveCount(0);
  // No words of a book before a piece has been moved, and nothing to read first.
  await expect(page.getByTestId('lesson')).toHaveCount(0);
  await expect(page.getByTestId('lesson-next')).toHaveCount(0);
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
  /** Makes the move a step asks for, on the board, and goes on. */
  const doStep = async () => {
    const at = await lesson.getAttribute('data-step');
    await playMove(lesson, (await lesson.getAttribute('data-answer'))!);
    await expect(lesson).toHaveAttribute('data-done', 'true');
    await page.getByTestId('lesson-next').click();
    // The lesson is gone once its last step is done: do not wait for an attribute of what is no longer there.
    await expect(async () => expect((await page.getByTestId('learn-complete').isVisible()) || (await lesson.getAttribute('data-step', { timeout: 500 }).catch(() => at)) !== at).toBeTruthy()).toPass({ timeout: 10_000 });
  };
  const doToEnd = async () => {
    const steps = Number(await lesson.getAttribute('data-steps'));
    for (let i = Number(await lesson.getAttribute('data-step')); i <= steps; i++) await doStep();
    await expect(page.getByTestId('learn-complete')).toBeVisible();
  };
  await doStep();
  // The rook: a move the rules allow but the task did not ask for is put back and called legal, not wrong.
  await expect(page.getByTestId('hand-task')).toHaveText('Move the rook to the marked square.');
  await playMove(lesson, 'a1a2');
  await expect(page.getByTestId('hand-other')).toHaveText('Not the move asked for.');
  await expect(lesson.locator('.board')).toHaveAttribute('data-fen', '6k1/8/8/8/8/8/8/R6K w - - 0 1');
  // "Show me" makes the move for someone who is stuck.
  await page.getByTestId('hand-show').click();
  await expect(lesson).toHaveAttribute('data-done', 'true');
  await page.getByTestId('lesson-next').click();
  await expect(lesson).toHaveAttribute('data-step', '3');
  // Left and come back to: the lesson opens where it was.
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  await expect(lesson).toHaveAttribute('data-step', '3');
  await doToEnd();
  await expect(page.getByTestId('learn-complete')).toContainText('Lesson done.');
  // The next rules lesson can follow at once.
  await expect(page.getByTestId('learn-next-lesson')).toHaveText('Next: The knight and the pawn');
  await page.getByTestId('learn-next-lesson').click();
  await expect(page.getByTestId('learn-complete')).toHaveCount(0);
  await expect(lesson).toContainText('The knight moves in an L');
  await doToEnd();
  await expect(page.getByTestId('learn-next-lesson')).toHaveText('Next: Check, checkmate and castling');
  // Enough for today: the day ends without a single position asked or scored.
  await page.getByTestId('learn-enough').click();
  await expect(page.getByTestId('summary')).toBeVisible();
  expect(await attemptsOnDevice(page)).toBe(0);
  // A day that is done does not list its parts again.
  await expect(page.getByTestId('scoresheet')).toHaveCount(0);
  await page.goto('./#/learn');
  await expect(page.locator('.up-next')).toContainText('Check, checkmate and castling');
  // The third lesson, from its topic's page: check, mate, castling, en passant, a first move. The book's chapter is the topic's second lesson.
  await page.goto('./#/learn/rules.pawn-castling');
  await expect(page.getByTestId('start-lesson')).toHaveCount(2);
  await page.getByTestId('start-lesson').first().click();
  await expect(lesson).toContainText('Check, checkmate, castling');
  for (let i = 1; i <= 7; i++) {
    await expect(lesson).toHaveAttribute('data-step', String(i));
    await playMove(lesson, (await lesson.getAttribute('data-answer'))!);
    await expect(lesson).toHaveAttribute('data-done', 'true');
    if (i === 4) await expect(page.getByTestId('hand-done')).toHaveText('Checkmate.');
    await page.getByTestId('lesson-next').click();
  }
  await expect(page.getByTestId('concept')).toHaveAttribute('data-stage', 'taught');
  expect(await attemptsOnDevice(page)).toBe(0);
});

test('someone who plays often is not shown the rules and starts on harder positions', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await page.goto('./');
  await page.getByTestId('tour-try').click();
  await playMove(page.getByTestId('tour-step'), 'e2e8');
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-played-often').click();
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-sign-in-later').click();
  await page.getByTestId('chesscom-skip').click();
  await openApp(page, '#/today');
  await expect(page.getByTestId('block-learn')).toContainText('Hanging pieces');
  await page.goto('./#/learn');
  // The rules are there for anyone, as the last group.
  await expect(page.locator('.concept-group h2').first()).not.toHaveText('The rules');
  await expect(page.locator('.concept-group h2').last()).toHaveText('The rules');
  await page.goto('./#/practice/run?concept=mate.in-two');
  const rating = async () => {
    const id = (await page.getByTestId('puzzle').getAttribute('data-puzzle-id'))!;
    return page.evaluate(async (pid) => ((await (await fetch('./packs/lichess-core.json')).json()) as { id: string; rating: number }[]).find((p) => p.id === pid)!.rating, id);
  };
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  const first = await rating();
  // 1200 to start from, 200 under it for the first of a sitting.
  expect(first).toBeGreaterThanOrEqual(940);
  expect(first).toBeLessThanOrEqual(1060);
});

test('the tour links Chess.com for a guest', async ({ page }) => {
  await mockChessCom(page);
  await fakeAccounts(page, SAM);
  await page.goto('./');
  await page.getByTestId('tour-try').click();
  await playMove(page.getByTestId('tour-step'), 'e2e8');
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-played-rules').click();
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-sign-in-later').click();
  await page.getByTestId('chesscom-input').fill('samplays');
  await page.getByTestId('chesscom-check').click();
  await expect(page.getByTestId('chesscom-found')).toContainText('900');
  await page.getByTestId('chesscom-confirm').click();
  await openApp(page, '#/account');
  await expect(page.getByTestId('account-chesscom')).toContainText('samplays');
});

test('the tour links a Lichess account for a guest (ADR-103)', async ({ page }) => {
  await page.route('**/lichess.org/api/user/SamOnLichess', (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { username: 'SamOnLichess', profile: { realName: 'Sam P' }, perfs: { rapid: { rating: 1410, games: 12 }, blitz: { rating: 1350, games: 40 } } } }));
  await page.route('**/lichess.org/api/user/nobody-here', (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, json: { error: 'Not found' } }));
  await page.route('**/lichess.org/api/games/user/**', (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/x-ndjson', body: '' }));
  await fakeAccounts(page, SAM);
  await page.goto('./');
  await page.getByTestId('tour-try').click();
  await playMove(page.getByTestId('tour-step'), 'e2e8');
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-played-rules').click();
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-sign-in-later').click();
  await expect(page.getByTestId('tour-step')).toContainText('Where do you play?');
  await expect(page.getByTestId('chesscom-skip')).toHaveText('I don’t play online');
  await page.getByTestId('games-site-lichess').click();
  await page.getByTestId('chesscom-input').fill('nobody-here');
  await page.getByTestId('chesscom-check').click();
  await expect(page.getByTestId('chesscom-error')).toContainText('No Lichess player is called “nobody-here”');
  await page.getByTestId('chesscom-input').fill('https://lichess.org/@/SamOnLichess');
  await page.getByTestId('chesscom-check').click();
  await expect(page.getByTestId('chesscom-found')).toContainText('Sam P');
  await expect(page.getByTestId('chesscom-found')).toContainText('Rapid 1410');
  await page.getByTestId('chesscom-confirm').click();
  await openApp(page, '#/account');
  await expect(page.getByTestId('account-chesscom')).toContainText('Linked to SamOnLichess on Lichess.');
});

test('Skip leaves the tour from any of its screens, for good', async ({ page }) => {
  await fakeAccounts(page, SAM);
  for (const screen of [2, 3, 4]) {
    await page.goto('./');
    await page.evaluate(() => {
      localStorage.removeItem('ct.tour');
      localStorage.removeItem('ct.guest');
    });
    await page.reload();
    await page.getByTestId('tour-try').click();
    if (screen > 2) {
      await playMove(page.getByTestId('tour-step'), 'e2e8');
      await page.getByTestId('tour-continue').click();
      await page.getByTestId('tour-played-rules').click();
    }
    if (screen > 3) await page.getByTestId('tour-continue').click();
    await expect(page.getByTestId('tour-step')).toHaveAttribute('data-step', String(screen));
    await page.getByTestId('tour-skip').click();
    await expect(page.getByTestId('today')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('today')).toBeVisible();
    await expect(page.getByTestId('welcome')).toHaveCount(0);
  }
});

test('a wrong move is taken back, and after two the answer can be shown', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await page.goto('./');
  await page.getByTestId('tour-try').click();
  const step = page.getByTestId('tour-step');
  const board = step.locator('.board');
  const start = await board.getAttribute('data-fen');
  // The answer can always be shown (the board cannot be played without a pointer); it is offered as a button only after two misses.
  await expect(page.getByTestId('tour-show')).toHaveAttribute('data-offered', 'false');
  await playMove(step, 'e2e7');
  // The move stands for a moment and is then taken back; only then is another tried.
  await expect(step).toContainText('Not mate. Try another move.');
  await expect(board).toHaveAttribute('data-fen', start!);
  await expect(page.getByTestId('tour-solved')).toHaveCount(0);
  await playMove(step, 'a2a3');
  await expect(page.getByTestId('tour-show')).toHaveAttribute('data-offered', 'true');
  await expect(board).toHaveAttribute('data-fen', start!);
  await page.getByTestId('tour-show').click();
  await expect(page.getByTestId('tour-solved')).toHaveText('Checkmate.');
  await expect(board).not.toHaveAttribute('data-fen', start!);
});

test('a guest practises, signs in, and every answer is still there', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await failPuzzle(page);
  expect(await attemptsOnDevice(page)).toBe(1);
  await openApp(page, '#/today');
  await page.getByTestId('account-link').click();
  await expect(page.getByTestId('account')).toContainText('Not signed in');
  await expect(page.getByTestId('sign-out')).toHaveCount(0);
  await page.getByTestId('keep-sign-in').click();
  await expect(page.getByTestId('account')).toContainText(SAM, { timeout: 20_000 });
  await expect(page.getByTestId('keep-progress')).toHaveCount(0);
  await openApp(page, '#/today');
  await expect(page.getByTestId('greeting')).toHaveText(/^Good (morning|afternoon|evening), sam$/);
  expect(await attemptsOnDevice(page)).toBe(1);
  await openApp(page, '#/practice');
  await expect(page.getByTestId('practice-home')).toContainText('1 in the queue');
  await openApp(page, '#/account');
  await expect(page.getByTestId('account')).toContainText(SAM);
  await expect(page.getByTestId('keep-progress')).toHaveCount(0);
});

test('sign-in abandoned: still a guest with every answer', async ({ page }) => {
  await fakeAccounts(page, '');
  await tourToToday(page);
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await failPuzzle(page);
  await openApp(page, '#/account');
  await page.getByTestId('keep-sign-in').click();
  await expect(page.getByTestId('sign-in-error')).toBeVisible();
  await expect(page.getByTestId('account')).toContainText('Not signed in');
  await page.reload();
  await openApp(page, '#/practice');
  await expect(page.getByTestId('practice-home')).toContainText('1 in the queue');
  expect(await attemptsOnDevice(page)).toBe(1);
});

test('two tabs: the other tab follows when the guest signs in', async ({ page, context }) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  const other = await context.newPage();
  await fakeAccounts(other, SAM);
  await openApp(other, '#/today');
  await expect(other.getByTestId('greeting')).toHaveText(/^Good (morning|afternoon|evening)$/);
  await openApp(page, '#/account');
  await page.getByTestId('keep-sign-in').click();
  await expect(page.getByTestId('account')).toContainText(SAM, { timeout: 20_000 });
  await expect(other.getByTestId('greeting')).toHaveText(/, sam$/, { timeout: 20_000 });
});

test('storage refused: the welcome screen says practice cannot be kept, and the position still works', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('refused', 'QuotaExceededError');
    };
  });
  await page.goto('./');
  await expect(page.getByTestId('welcome')).toBeVisible();
  await expect(page.getByTestId('storage-warning')).toContainText('will not be kept');
  await page.getByTestId('tour-try').click();
  await playMove(page.getByTestId('tour-step'), 'e2e8');
  await expect(page.getByTestId('tour-solved')).toBeVisible();
});

test('first open with no connection once the app is stored: the tour and its position work', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'offline is driven in Chromium only');
  await fakeAccounts(page, SAM);
  await page.goto('./');
  await expect(page.getByTestId('welcome')).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect.poll(async () => page.evaluate(async () => {
    let n = 0;
    for (const k of await caches.keys()) n += (await (await caches.open(k)).keys()).length;
    return n;
  }), { timeout: 60_000 }).toBeGreaterThan(20);
  await context.setOffline(true);
  await page.reload();
  await page.getByTestId('tour-try').click();
  await playMove(page.getByTestId('tour-step'), 'e2e8');
  await expect(page.getByTestId('tour-solved')).toBeVisible();
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-played-rules').click();
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-sign-in-later').click();
  await page.getByTestId('chesscom-skip').click();
  await expect(page.getByTestId('today')).toBeVisible();
});

test('I have an account: straight to Today, with no tour', async ({ page }) => {
  await fakeAccounts(page, SAM, { state: state({ profiles: [profileOf(SAM, 'Sam')] }) });
  await signIn(page);
  await openApp(page, '#/today');
  await expect(page.getByTestId('greeting')).toHaveText(/, Sam$/);
  await expect(page.getByTestId('keep-progress')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('greeting')).toBeVisible();
  await expect(page.getByTestId('welcome')).toHaveCount(0);
});

test('a brand-new account from "I have an account" is let in', async ({ page }) => {
  await fakeAccounts(page, 'pat@example.com');
  await signIn(page);
  await openApp(page, '#/today');
  await expect(page.getByTestId('greeting')).toHaveText(/, pat$/);
});

test('signing out shows the welcome screen, not the tour, and the next guest starts clean', async ({ page }) => {
  await fakeAccounts(page, SAM, { state: state({ profiles: [profileOf(SAM, 'Sam')] }) });
  await signIn(page);
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await failPuzzle(page);
  await openApp(page, '#/account');
  await page.getByTestId('sign-out').click();
  await expect(page.getByTestId('welcome')).toBeVisible();
  await page.getByTestId('tour-try').click();
  // Past the tour already: straight into the app, as a guest, with none of the account's practice.
  await openApp(page, '#/practice');
  await expect(page.getByTestId('practice-home')).toContainText('0 in the queue');
  await openApp(page, '#/today');
  await expect(page.getByTestId('greeting')).toHaveText(/^Good (morning|afternoon|evening)$/);
});

test('a blocked account sees only the blocked screen', async ({ page }) => {
  await fakeAccounts(page, EVE);
  await signIn(page);
  await expect(page.getByTestId('blocked')).toContainText(EVE);
  await expect(page.getByTestId('tab-today')).toHaveCount(0);
  await expect(page.getByTestId('switch-account')).toBeVisible();
});

test('Today shows a guest one next step from the first day: sign in, then Chess.com; each can be put off (ADR-068)', async ({ page }, info) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  // The corner says "Sign in", and the step under the day's buttons asks for it, before a single answer.
  expect(await attemptsOnDevice(page)).toBe(0);
  await expect(page.getByTestId('account-link')).toHaveText('Sign in');
  await expect(page.getByTestId('keep-progress')).toContainText('Not signed in. Your progress is on this device only.');
  await expect(page.getByTestId('keep-sign-in')).toHaveText('Sign in with Google');
  await expect(page.getByTestId('link-chesscom-step')).toHaveCount(0);
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
  // Put off: gone for the day, and Chess.com takes its place.
  await page.getByTestId('keep-later').click();
  await expect(page.getByTestId('keep-progress')).toHaveCount(0);
  await expect(page.getByTestId('link-chesscom-step')).toContainText('Where do you play?');
  await page.reload();
  await expect(page.getByTestId('greeting')).toBeVisible();
  await expect(page.getByTestId('keep-progress')).toHaveCount(0);
  await page.getByTestId('link-chesscom-later').click();
  await expect(page.getByTestId('link-chesscom-step')).toHaveCount(0);
  // The next day signing in is asked for again; Chess.com stays away for a week.
  await page.evaluate(() => localStorage.setItem('ct.keepLater', String(Date.now() - 86_400_000)));
  await page.reload();
  await expect(page.getByTestId('keep-progress')).toBeVisible();
  await expect(page.getByTestId('link-chesscom-step')).toHaveCount(0);
  // Signing in from the step: the account opens with nothing more asked, and Chess.com is the next step a week on.
  await page.getByTestId('keep-sign-in').click();
  await expect(page.getByTestId('greeting')).toContainText(/sam/i, { timeout: 30_000 });
  await expect(page.getByTestId('after-sign-in')).toHaveCount(0);
  await expect(page.getByTestId('keep-progress')).toHaveCount(0);
  await expect(page.getByTestId('account-link')).toHaveText('S');
  await page.evaluate(() => localStorage.setItem('ct.chesscomLater', String(Date.now() - 8 * 86_400_000)));
  await page.reload();
  // On an iPhone an account is first shown how to put the app on the Home Screen (see the test of that below).
  if (info.project.name === 'iphone-webkit') await page.getByTestId('install-later').click();
  await expect(page.getByTestId('link-chesscom-step')).toBeVisible();
  await page.getByTestId('link-chesscom-go').click();
  await expect(page.getByTestId('account-chesscom')).toBeVisible();
});

test('signing in from the tour: the account opens, Chess.com is asked once in the tour\'s place, and the guest\'s answer about their chess is kept (ADR-068)', async ({ page }) => {
  await mockChessCom(page);
  await fakeAccounts(page, SAM);
  await page.goto('./');
  await page.getByTestId('tour-try').click();
  await playMove(page.getByTestId('tour-step'), 'e2e8');
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-played-often').click();
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-sign-in').click();
  // The tour's last question, now with the account open behind it.
  const after = page.getByTestId('after-sign-in');
  await expect(after).toContainText('Where do you play?', { timeout: 30_000 });
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ct.fake')!).signedIn)).toBe(SAM);
  await page.getByTestId('chesscom-input').fill('samplays');
  await page.getByTestId('chesscom-check').click();
  await expect(page.getByTestId('chesscom-found')).toContainText('900');
  await page.getByTestId('chesscom-confirm').click();
  await expect(page.getByTestId('greeting')).toContainText(/sam/i);
  await expect(after).toHaveCount(0);
  await expect(page.getByTestId('keep-progress')).toHaveCount(0);
  await expect(page.getByTestId('link-chesscom-step')).toHaveCount(0);
  // Asked once: not after a reload, and the tour does not come back.
  await page.reload();
  await expect(page.getByTestId('greeting')).toContainText(/sam/i);
  await expect(after).toHaveCount(0);
  await openApp(page, '#/account');
  await expect(page.getByTestId('account-chesscom')).toContainText('samplays');
  // "I play often" was said as a guest and is the account's now: the first puzzle is a harder one.
  await page.goto('./#/practice/run?concept=mate.in-two');
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  const id = (await page.getByTestId('puzzle').getAttribute('data-puzzle-id'))!;
  const rating = await page.evaluate(async (pid) => ((await (await fetch('./packs/lichess-core.json')).json()) as { id: string; rating: number }[]).find((p) => p.id === pid)!.rating, id);
  expect(rating).toBeGreaterThanOrEqual(940);
});

test('the Chess.com question after a sign-in from the tour survives a reload, can be passed, and is not asked again (ADR-068)', async ({ page }, info) => {
  await fakeAccounts(page, SAM);
  await page.goto('./');
  await page.getByTestId('tour-try').click();
  await playMove(page.getByTestId('tour-step'), 'e2e8');
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-played-rules').click();
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-sign-in').click();
  const after = page.getByTestId('after-sign-in');
  await expect(after).toContainText('Where do you play?', { timeout: 30_000 });
  // On a phone the page is left for Google's and loaded again: the question is kept on the device, not in memory.
  await page.reload();
  await expect(after).toContainText('Where do you play?', { timeout: 30_000 });
  await page.getByTestId('chesscom-skip').click();
  await expect(page.getByTestId('greeting')).toContainText(/sam/i);
  await page.reload();
  await expect(page.getByTestId('greeting')).toContainText(/sam/i);
  await expect(after).toHaveCount(0);
  // Not linked: it is a next step on Today (after the Home Screen, on an iPhone), and does not block anything.
  if (info.project.name === 'iphone-webkit') await page.getByTestId('install-later').click();
  await expect(page.getByTestId('link-chesscom-step')).toBeVisible();
  await expect(page.getByTestId('start-session')).toBeEnabled({ timeout: 60_000 });
});

test('putting the app on the Home Screen is one of the next steps on Today: after signing in on an iPhone, and wherever the browser can install it (ADR-068)', async ({ page }, info) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await page.getByTestId('keep-later').click();
  await expect(page.getByTestId('install-card')).toHaveCount(0);
  if (info.project.name === 'iphone-webkit') {
    // A guest on an iPhone is not sent to the Home Screen: the app there keeps its own data and would start from nothing.
    await expect(page.getByTestId('link-chesscom-step')).toBeVisible();
    await page.evaluate(() => localStorage.removeItem('ct.keepLater'));
    await page.reload();
    await page.getByTestId('keep-sign-in').click();
    await expect(page.getByTestId('greeting')).toContainText(/sam/i, { timeout: 30_000 });
    const card = page.getByTestId('install-card');
    await expect(card).toContainText('Put it on your Home Screen');
    await expect(card).toContainText('Sign in there with the same Google account');
    await expect(card).toContainText('Add to Home Screen');
    await expect(page.getByTestId('link-chesscom-step')).toHaveCount(0);
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    // Put off: away for a week, and Chess.com is next.
    await page.getByTestId('install-later').click();
    await expect(card).toHaveCount(0);
    await expect(page.getByTestId('link-chesscom-step')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('greeting')).toBeVisible();
    await expect(card).toHaveCount(0);
    await page.evaluate(() => localStorage.setItem('ct.installLater', String(Date.now() - 8 * 86_400_000)));
    await page.reload();
    await expect(card).toBeVisible();
    return;
  }
  // A desktop browser: only once it offers to install, and then with one button, to a guest too.
  await expect(page.getByTestId('link-chesscom-step')).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as { __prompted: number };
    w.__prompted = 0;
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => { w.__prompted++; }, userChoice: Promise.resolve({ outcome: 'accepted' }) }));
  });
  const card = page.getByTestId('install-card');
  await expect(card).toContainText('Install the app');
  await expect(page.getByTestId('link-chesscom-step')).toHaveCount(0);
  await page.getByTestId('install-now').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __prompted: number }).__prompted)).toBe(1);
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('link-chesscom-step')).toBeVisible();
});

test('signing in from the tour as someone new to chess: no Chess.com question, and the rules are the day (ADR-068)', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await page.goto('./');
  await page.getByTestId('tour-try').click();
  await page.getByTestId('tour-show').click();
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-played-new').click();
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-sign-in').click();
  await expect(page.getByTestId('greeting')).toContainText(/sam/i, { timeout: 30_000 });
  await expect(page.getByTestId('after-sign-in')).toHaveCount(0);
  await expect(page.getByTestId('block-learn')).toContainText('The king, rook, bishop and queen');
  await expect(page.getByTestId('link-chesscom-step')).toHaveCount(0);
});

test('a sign-in from the tour that does not finish says so and leaves both ways open', async ({ page }) => {
  await fakeAccounts(page, '');
  await page.goto('./');
  await page.getByTestId('tour-try').click();
  await playMove(page.getByTestId('tour-step'), 'e2e8');
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-played-rules').click();
  await page.getByTestId('tour-continue').click();
  await page.getByTestId('tour-sign-in').click();
  await expect(page.getByTestId('sign-in-error')).toBeVisible();
  await expect(page.getByTestId('tour-sign-in')).toBeEnabled();
  await page.getByTestId('tour-sign-in-later').click();
  await expect(page.getByTestId('tour-step')).toContainText('Where do you play?');
  await page.getByTestId('chesscom-skip').click();
  await openApp(page, '#/today');
  // Put off in the tour, it is still the next step on Today.
  await expect(page.getByTestId('keep-progress')).toBeVisible();
});

test('a guest\'s day is counted: how far the tour got and an answer, and nothing that says what was played', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await failPuzzle(page);
  await hide(page);
  const rows = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('ct.fake')!).usage) as Record<string, unknown>[]);
  await expect.poll(async () => (await rows()).map((r) => r.answers), { timeout: 20_000 }).toEqual([1]);
  const [row] = await rows();
  expect(row).toMatchObject({ guest: true, tour: 4, answers: 1, chesscom: false });
  expect(String(row!.uid)).toMatch(/^anon-/);
  expect(Object.keys(row!).sort()).toEqual(['answers', 'chesscom', 'day', 'dayNum', 'device', 'finished', 'guest', 'installed', 'lessonSteps', 'minutes', 'platform', 'since', 'started', 'tour', 'uid', 'v']);
  // Signed in, the same day is counted under the account, which names the guest it was.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });
  await openApp(page, '#/account');
  await page.getByTestId('keep-sign-in').click();
  await expect(page.getByTestId('account')).toContainText(SAM, { timeout: 20_000 });
  await expect.poll(async () => (await rows()).filter((r) => r.uid === `fake-${SAM}`).map((r) => [r.guest, r.was === row!.uid, r.answers]), { timeout: 20_000 }).toEqual([[false, true, 1]]);
});

test('opens offline once allowed', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'offline is driven in Chromium only');
  await fakeAccounts(page, SAM, { state: state({ profiles: [profileOf(SAM, 'Sam')] }) });
  await signIn(page);
  await openApp(page, '#/today');
  await expect(page.getByTestId('greeting')).toBeVisible();
  // The app must be stored first: offline, only the service worker can serve it.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect(page.getByTestId('offline-ready')).toHaveAttribute('data-ready', 'true');
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('greeting')).toBeVisible();
  await expect(page.getByTestId('welcome')).toHaveCount(0);
});

test('a guest opens offline too', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'offline is driven in Chromium only');
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect(page.getByTestId('offline-ready')).toHaveAttribute('data-ready', 'true');
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('greeting')).toBeVisible();
});

test('signing in on a device of an account that has a copy merges both', async ({ browser }, info) => {
  const a = await browser.newContext(info.project.use);
  const pa = await a.newPage();
  await fakeAccounts(pa, SAM, { state: state({ profiles: [profileOf(SAM, 'Sam')] }) });
  await signIn(pa);
  await openApp(pa, '#/learn/safety.hanging-pieces');
  await pa.getByTestId('start-lesson').first().click();
  await expect(pa.getByTestId('hand-lesson')).toBeVisible();
  await hide(pa);
  await expect.poll(async () => pa.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ct.fake')!).copies).length), { timeout: 20_000 }).toBe(1);
  const server = await pa.evaluate(() => localStorage.getItem('ct.fake')!);
  await a.close();

  // The second device is used as a guest first, then signs in to the same account.
  const b = await browser.newContext(info.project.use);
  const pb = await b.newPage();
  await fakeAccounts(pb, SAM, { state: { ...JSON.parse(server), signedIn: null } });
  await tourToToday(pb);
  await openApp(pb, '#/practice/run?concept=mate.in-one');
  await failPuzzle(pb);
  await openApp(pb, '#/account');
  await pb.getByTestId('keep-sign-in').click();
  await expect(pb.getByTestId('account')).toContainText(SAM, { timeout: 20_000 });
  await openApp(pb, '#/learn');
  await expect(pb.getByTestId('concept-safety.hanging-pieces')).toHaveAttribute('data-stage', 'started', { timeout: 20_000 });
  await openApp(pb, '#/practice');
  await expect(pb.getByTestId('practice-home')).toContainText('1 in the queue');
  await b.close();
});

test('a new device of an account with a copy, signed in from the welcome screen, gets the progress', async ({ browser }, info) => {
  const a = await browser.newContext(info.project.use);
  const pa = await a.newPage();
  await fakeAccounts(pa, SAM, { state: state({ profiles: [profileOf(SAM, 'Sam')] }) });
  await signIn(pa);
  await openApp(pa, '#/learn/safety.hanging-pieces');
  await pa.getByTestId('start-lesson').first().click();
  await expect(pa.getByTestId('hand-lesson')).toBeVisible();
  await hide(pa);
  await expect.poll(async () => pa.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ct.fake')!).copies).length), { timeout: 20_000 }).toBe(1);
  const server = await pa.evaluate(() => localStorage.getItem('ct.fake')!);
  await a.close();

  const b = await browser.newContext(info.project.use);
  const pb = await b.newPage();
  await fakeAccounts(pb, SAM, { state: { ...JSON.parse(server), signedIn: null } });
  await signIn(pb);
  await openApp(pb, '#/learn');
  // Under load the copy can miss the few seconds the app waits for it, and is then merged behind the app.
  await expect(pb.getByTestId('concept-safety.hanging-pieces')).toHaveAttribute('data-stage', 'started', { timeout: 30_000 });
  await b.close();
});

test('a member sees none of the owner things', async ({ page }) => {
  await fakeAccounts(page, SAM, { state: state({ profiles: [profileOf(SAM, 'Sam')] }) });
  await signIn(page);
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await failPuzzle(page);
  await page.getByRole('button', { name: 'Show the answer' }).click();
  await expect(page.getByTestId('verdict-revealed')).toBeVisible();
  await expect(page.getByTestId('flag-item')).toHaveCount(0);
  await openApp(page, '#/progress/more/data');
  await expect(page.getByTestId('card-data')).toBeVisible();
  await expect(page.getByTestId('card-remote')).toHaveCount(0);
  await openApp(page, '#/account');
  await expect(page.getByTestId('account')).toContainText(SAM);
  await expect(page.getByTestId('card-remote')).toHaveCount(0);
  await expect(page.getByTestId('manage-access')).toHaveCount(0);
  await openApp(page, '#/practice/openings');
  await page.getByTestId('openings-more').locator('summary').click();
  await expect(page.getByTestId('course-row')).toHaveCount(0);
  // The two opening topics are everyone's since each has a lesson from a public-domain book
  // (ADR-077; they were the owner's alone, ADR-070). The links to the courses he pays for are still his.
  await openApp(page, '#/learn');
  await expect(page.getByTestId('learn-counts')).toContainText('of 29 learned');
  for (const g of await page.getByTestId('course-group').all()) if ((await g.getAttribute('open')) === null) await g.locator('summary').click();
  await expect(page.getByTestId('learn-home')).toContainText('The Italian Game as White');
  await expect(page.getByTestId('learn-home')).toContainText('Meeting the Caro-Kann as White');
  await openApp(page, '#/learn/opening.italian');
  await expect(page.getByTestId('start-lesson').first()).toHaveText('Start the lesson');
  await expect(page.locator('.page')).not.toContainText('Chessreps');
  await page.goto('./#/admin');
  await expect(page.getByTestId('greeting')).toBeVisible();
});

test('the admin keeps the owner things', async ({ page }) => {
  await fakeAccounts(page, ADMIN, { state: state({ profiles: [profileOf(ADMIN, 'Kyran')] }) });
  await signIn(page);
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await failPuzzle(page);
  await page.getByRole('button', { name: 'Show the answer' }).click();
  await expect(page.getByTestId('verdict-revealed')).toBeVisible();
  await expect(page.getByTestId('flag-item')).toBeVisible();
  await openApp(page, '#/account');
  await expect(page.getByTestId('card-remote')).toBeVisible();
  await openApp(page, '#/practice/openings');
  await page.getByTestId('openings-more').locator('summary').click();
  await expect(page.getByTestId('course-row').first()).toBeVisible();
  await openApp(page, '#/learn');
  await expect(page.getByTestId('learn-counts')).toContainText('of 29 learned');
  for (const g of await page.getByTestId('course-group').all()) if ((await g.getAttribute('open')) === null) await g.locator('summary').click();
  await expect(page.getByTestId('learn-home')).toContainText('The Italian Game as White');
  // His paid courses are still linked for him.
  await openApp(page, '#/learn/opening.italian');
  await expect(page.locator('.page')).toContainText('Chessreps');
});

test('unlinking Chess.com from the account page', async ({ page }) => {
  await mockChessCom(page);
  await fakeAccounts(page, SAM, { state: state({ profiles: [profileOf(SAM, 'Sam')] }) });
  await signIn(page);
  await openApp(page, '#/account');
  await page.getByTestId('chesscom-change').click();
  await page.getByTestId('chesscom-input').fill('samplays');
  await page.getByTestId('chesscom-check').click();
  await page.getByTestId('chesscom-confirm').click();
  await expect(page.getByTestId('account-chesscom')).toContainText('samplays');
  // The profile, which the admin page reads, notes that Chess.com is linked and not the name.
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ct.fake')!).profiles[0].chesscom)).toBe('linked');
  expect(await page.evaluate(() => localStorage.getItem('ct.fake')!)).not.toContain('samplays');
  await page.getByTestId('chesscom-unlink').click();
  await expect(page.getByTestId('account-chesscom')).toContainText('Not linked');
});

test('the admin flags any screen with a note', async ({ page }) => {
  await fakeAccounts(page, ADMIN, { state: state({ profiles: [profileOf(ADMIN, 'Kyran')] }) });
  await signIn(page);
  await openApp(page, '#/learn');
  await page.getByTestId('screen-flag').click();
  await page.getByTestId('flag-note').fill('Too much text at the top');
  await page.getByTestId('flag-save').click();
  await expect(page.getByTestId('flag-sheet')).toHaveCount(0);
  // Before a puzzle is answered there is no position flag, but the screen can be flagged from the bar.
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  await expect(page.getByTestId('flag-item')).toHaveCount(0);
  // One flag in sight: the bar's (the corner one is hidden on exercise screens).
  await expect(page.getByTestId('screen-flag').filter({ visible: true })).toHaveCount(1);
  await expect(page.locator('.run-bar').getByTestId('screen-flag')).toBeVisible();
  await openApp(page, '#/progress/more/data');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('backup-download').click()]);
  const backup = JSON.parse(await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8')));
  const flags = backup.data.settings.filter((r: { key: string }) => r.key.startsWith('flag:')).map((r: { value: unknown }) => r.value);
  expect(flags).toContainEqual(expect.objectContaining({ kind: 'screen', route: '#/learn', heading: 'Course', note: 'Too much text at the top' }));
});

test('a member has no flag on any screen', async ({ page }) => {
  await fakeAccounts(page, SAM, { state: state({ profiles: [profileOf(SAM, 'Sam')] }) });
  await signIn(page);
  await openApp(page, '#/learn');
  await expect(page.getByTestId('learn-home')).toBeVisible();
  await expect(page.getByTestId('screen-flag')).toHaveCount(0);
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  await expect(page.getByTestId('screen-flag')).toHaveCount(0);
});

test('the look can be changed on the Account page', async ({ page }) => {
  await fakeAccounts(page, SAM, { state: state({ profiles: [profileOf(SAM, 'Sam')] }) });
  await signIn(page);
  await openApp(page, '#/account');
  await page.getByTestId('look-night').click();
  await expect(page.locator('html')).toHaveAttribute('data-look', 'night');
  await page.getByTestId('look-clubroom').click();
  await expect(page.locator('html')).toHaveAttribute('data-look', 'clubroom');
});

/** Today as the app counts days: whole local days since 1970. */
const TODAY = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60_000) / 86_400_000);
function usageRow(uid: string, back: number, over: Record<string, unknown> = {}) {
  const dayNum = TODAY - back;
  return {
    uid, dayNum, day: 'x', device: 'aaaaaaaa', since: dayNum, guest: false, answers: 5, lessonSteps: 1, started: 1, finished: 0, minutes: 6,
    installed: false, platform: 'ios', chesscom: false, v: '0.1.0', ...over,
  };
}
const usageOf = (rows: ReturnType<typeof usageRow>[]) => Object.fromEntries(rows.map((r) => [`${r.uid}_${r.dayNum}_${r.device}`, r]));
/** The admin with a history, a guest who signed in (Sam), a guest who left the tour today, and one who never came back. */
const COUNTED = usageOf([
  usageRow(`fake-${ADMIN}`, 0, { since: TODAY - 20, answers: 10, installed: true }),
  usageRow(`fake-${ADMIN}`, 8, { since: TODAY - 20 }),
  usageRow('anon-sam', 3, { guest: true, tour: 4, answers: 3, finished: 1 }),
  usageRow(`fake-${SAM}`, 2, { was: 'anon-sam', since: TODAY - 3, answers: 6, chesscom: true }),
  usageRow(`fake-${SAM}`, 0, { was: 'anon-sam', since: TODAY - 3, answers: 1, chesscom: true, platform: 'android' }),
  usageRow('anon-cy', 0, { guest: true, tour: 2, answers: 0, lessonSteps: 0, started: 0, minutes: 1 }),
  usageRow('anon-dee', 10, { guest: true, tour: 4, finished: 1 }),
]);

test('the admin page: people, practice, a first visit and coming back, from the counts', async ({ page }) => {
  await fakeAccounts(page, ADMIN, { state: state({ profiles: [profileOf(ADMIN, 'Kyran'), profileOf(SAM, 'Sam')], usage: COUNTED }) });
  await signIn(page);
  await openApp(page, '#/account');
  await page.getByTestId('manage-access').click();
  await expect(page.getByTestId('admin-glance')).toBeVisible();
  // Three people today (the admin, Sam, the guest who left the tour); the admin's own row of today is added as the page opens.
  await expect(page.getByTestId('glance-today').locator('.tile-value')).toHaveText('3');
  await expect(page.getByTestId('glance-7').locator('.tile-value')).toHaveText('3');
  await expect(page.getByTestId('glance-7')).toContainText('2 the 7 before');
  await expect(page.getByTestId('glance-30').locator('.tile-value')).toHaveText('4');
  await expect(page.getByTestId('glance-new').locator('.tile-value')).toHaveText('2');
  await expect(page.getByTestId('glance-accounts').locator('.tile-value')).toHaveText('2');
  // A day's bar says what it holds.
  await page.getByTestId('admin-people-chart').locator(`[data-day="${TODAY}"]`).dispatchEvent('click');
  await expect(page.getByTestId('admin-people-chart-readout')).toContainText('3 people, 1 new');
  await page.getByTestId('admin-answers-chart').locator(`[data-day="${TODAY - 2}"]`).dispatchEvent('click');
  await expect(page.getByTestId('admin-answers-chart-readout')).toContainText('6 positions');
  await page.getByTestId('admin-span-90').click();
  await expect(page.getByTestId('admin-people-chart').locator('[data-day]')).toHaveCount(90);
  // A first visit: Sam, the guest who left, the one who never came back (the admin was first seen 20 days ago and is one of the four).
  const step = (k: string) => page.getByTestId('admin-first-visit-steps').locator(`[data-step="${k}"] .step-n`);
  await expect(step('opened')).toHaveText('4');
  await expect(step('toured')).toHaveText('2 · 50%');
  await expect(step('signedIn')).toHaveText('2 · 50%');
  await expect(step('cameBack')).toHaveText('2 · 50%');
  // Coming back: counts in the cells, and a week of fewer than five people says so.
  await expect(page.getByTestId('admin-cohort-table').locator('tbody tr')).toHaveCount(8);
  await expect(page.getByTestId('admin-cohort-table').locator(`tr[data-week="${TODAY - 6}"]`)).toContainText('too few to read');
  // How they use it, each share with its count.
  await expect(page.getByTestId('admin-splits')).toContainText('Home Screen app');
  await expect(page.getByTestId('admin-splits')).toContainText(/1 of 4, 25%/);
  // Accounts: guests are not listed, and the days Sam spent as a guest are Sam's.
  await expect(page.getByTestId('account-row')).toHaveCount(2);
  await expect(page.getByTestId('account-row').filter({ hasText: SAM })).toContainText('3 days, 10 positions');
  await expect(page.getByTestId('admin')).not.toContainText('anon-');
  await expect(page.getByTestId('admin-foot')).toContainText('Never positions, moves or games');
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
});

test('the admin page with nothing counted yet', async ({ page }) => {
  await fakeAccounts(page, ADMIN, { state: state({ profiles: [profileOf(ADMIN, 'Kyran')] }) });
  await signIn(page);
  await openApp(page, '#/admin');
  // The admin's own day is sent as the app opens; the page shows it at the latest after "Refresh".
  await expect(async () => {
    await page.getByTestId('admin-refresh').click();
    await expect(page.getByTestId('glance-today').locator('.tile-value')).toHaveText('1', { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByTestId('admin-first-visit')).toBeVisible();
  await expect(page.getByTestId('account-row')).toHaveCount(1);
  await expect(page.getByTestId('account-block')).toHaveCount(0);
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
});

test('the admin blocks an account, deletes its saved progress, and unblocks it', async ({ page }) => {
  const manifest = { rev: 1, chunks: 1, bytes: 100, sha256: 'x', exportTime: '2026-11-20T10:00:00.000Z', deviceId: 'd', appVersion: 't', schemaVersion: 4 };
  await fakeAccounts(page, ADMIN, { state: state({ profiles: [profileOf(ADMIN, 'Kyran'), profileOf(SAM, 'Sam')], copies: { [`fake-${SAM}`]: { manifest, chunks: ['x'] } } }) });
  await signIn(page);
  await openApp(page, '#/admin');
  const sam = page.getByTestId('account-row').filter({ hasText: SAM });
  await expect(sam.getByTestId('delete-copy')).toHaveCount(0);
  await sam.getByTestId('account-block').click();
  await expect(sam).toContainText('blocked');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ct.fake')!).blocked)).toContain(SAM);
  await sam.getByTestId('delete-copy').click();
  await sam.getByTestId('delete-copy-confirm').click();
  await expect(sam.getByTestId('delete-copy')).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ct.fake')!).copies))).toEqual([]);
  await sam.getByTestId('account-unblock').click();
  await expect(sam.getByTestId('account-block')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ct.fake')!).blocked)).not.toContain(SAM);
});

test('the share button: the link is copied where there is no share sheet, and the share sheet gets the app\'s name and address where there is one', async ({ page, context }, info) => {
  await fakeAccounts(page, SAM, { tourDone: true });
  // A share sheet that notes what it was given (a desktop browser has none; a phone's cannot be driven).
  await page.addInitScript(() => {
    (window as unknown as { __shared: unknown[] }).__shared = [];
    if (localStorage.getItem('ct.sheet')) Object.defineProperty(navigator, 'share', { value: async (d: unknown) => void (window as unknown as { __shared: unknown[] }).__shared.push(d), configurable: true });
    else Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });
  await page.goto('./');
  await page.getByTestId('tour-try').click();
  await openApp(page, '#/account');
  const share = page.getByTestId('account-share').getByTestId('share');
  await expect(share).toHaveText('Share Chess Trainer');
  if (info.project.name === 'desktop-chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await share.click();
    await expect(share).toHaveText('Link copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('http://localhost:4173/');
    await expect(share).toHaveText('Share Chess Trainer', { timeout: 5_000 });
  }
  await page.evaluate(() => localStorage.setItem('ct.sheet', '1'));
  await page.reload();
  await openApp(page, '#/account');
  await page.getByTestId('account-share').getByTestId('share').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared)).toEqual([{ title: 'Chess Trainer', text: 'Chess Trainer: ten minutes a day. A short lesson, positions to solve, and a check on what stuck.', url: 'http://localhost:4173/' }]);
});

test('what is saved: from the welcome screen before anything else, and from Account', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await page.goto('./');
  await page.getByTestId('tour-about').click();
  const about = page.getByTestId('what-is-saved');
  await expect(about).toContainText('On this device');
  await expect(about).toContainText('What is counted');
  await expect(about).toContainText('Never positions, moves or games');
  await expect(about).toContainText('Edward Lasker');
  await expect(about).toContainText('public domain in the United States');
  await expect(about).toContainText('the last twelve months, up to about 500 games');
  await expect(page.getByTestId('about-contact').getByRole('link')).toHaveAttribute('href', 'https://github.com/kyranstar/chess-trainer/issues');
  // Nobody is signed in: there is no account to delete.
  await expect(page.getByTestId('delete-account')).toHaveCount(0);
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
  await page.getByTestId('about-back').click();
  await expect(page.getByTestId('welcome')).toBeVisible();
  await page.getByTestId('tour-try').click();
  await page.getByTestId('tour-skip').click();
  await openApp(page, '#/account');
  await page.getByTestId('account-about').click();
  await expect(page.getByTestId('what-is-saved')).toContainText('In your account');
  await expect(page.getByTestId('delete-account')).toHaveCount(0);
});

test('deleting an account: nothing of it is left on the server, and the device goes on as a guest with every answer', async ({ page }) => {
  await fakeAccounts(page, SAM, { state: state({ profiles: [profileOf(SAM, 'Sam')], usage: usageOf([usageRow(`fake-${SAM}`, 1), usageRow('someone-else', 1)]) }) });
  await signIn(page);
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await failPuzzle(page);
  await hide(page);
  await expect.poll(async () => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ct.fake')!).copies).length), { timeout: 20_000 }).toBe(1);
  await page.evaluate(() => Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }));
  await openApp(page, '#/about');
  await page.getByTestId('delete-account').click();
  // Asked first; "Keep it" leaves everything.
  await page.getByTestId('delete-account-cancel').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ct.fake')!).profiles.length)).toBe(1);
  await page.getByTestId('delete-account').click();
  // The app starts again on the same page, with nobody signed in: there is no account left to delete.
  await Promise.all([page.waitForEvent('load'), page.getByTestId('delete-account-confirm').click()]);
  await expect(page.getByTestId('what-is-saved')).toBeVisible();
  await expect(page.getByTestId('about-delete')).toHaveCount(0);
  await openApp(page, '#/today');
  await expect(page.getByTestId('greeting')).toHaveText(/^Good (morning|afternoon|evening)$/);
  const server = await page.evaluate(() => JSON.parse(localStorage.getItem('ct.fake')!));
  expect(server.profiles).toEqual([]);
  expect(server.copies).toEqual({});
  expect(Object.values(server.usage as Record<string, { uid: string }>).some((r) => r.uid === `fake-${SAM}`)).toBe(false);
  expect(Object.values(server.usage as Record<string, { uid: string }>).some((r) => r.uid === 'someone-else')).toBe(true);
  expect(server.signedIn).toBeNull();
  // The practice is still here, a guest's now.
  expect(await attemptsOnDevice(page)).toBe(1);
  await openApp(page, '#/practice');
  await expect(page.getByTestId('practice-home')).toContainText('1 in the queue');
  await openApp(page, '#/account');
  await expect(page.getByTestId('account')).toContainText('Not signed in');
  // Nothing was sent back by the device afterwards.
  await hide(page);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ct.fake')!).profiles.length)).toBe(0);
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ct.fake')!).copies).length)).toBe(0);
});

test('deleting an account when Google wants a fresh sign-in first: the page says so and finishes after it', async ({ page }) => {
  await fakeAccounts(page, SAM, { state: state({ profiles: [profileOf(SAM, 'Sam')], reauth: true }) });
  await signIn(page);
  await openApp(page, '#/about');
  await page.getByTestId('delete-account').click();
  await page.getByTestId('delete-account-confirm').click();
  await expect(page.getByTestId('delete-reauth')).toBeVisible();
  await expect(page.getByTestId('what-is-saved')).toContainText('Sign in once more to finish');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ct.fake')!).profiles.length)).toBe(1);
  await Promise.all([page.waitForEvent('load'), page.getByTestId('delete-reauth').click()]);
  await expect(page.getByTestId('what-is-saved')).toBeVisible();
  await expect(page.getByTestId('about-delete')).toHaveCount(0);
  await openApp(page, '#/today');
  await expect(page.getByTestId('greeting')).toHaveText(/^Good (morning|afternoon|evening)$/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ct.fake')!).profiles)).toEqual([]);
});

test('another device of a deleted account becomes a guest with its practice and does not bring the account back', async ({ page }) => {
  await fakeAccounts(page, SAM, { state: state({ profiles: [profileOf(SAM, 'Sam')] }) });
  await signIn(page);
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await failPuzzle(page);
  await openApp(page, '#/today');
  // The account is deleted elsewhere: its profile and copy are gone from the server.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('ct.fake')!);
    s.profiles = [];
    s.copies = {};
    localStorage.setItem('ct.fake', JSON.stringify(s));
  });
  await page.reload();
  await expect(page.getByTestId('greeting')).toHaveText(/^Good (morning|afternoon|evening)$/, { timeout: 20_000 });
  expect(await attemptsOnDevice(page)).toBe(1);
  await hide(page);
  await page.waitForTimeout(1500);
  const server = await page.evaluate(() => JSON.parse(localStorage.getItem('ct.fake')!));
  expect(server.profiles).toEqual([]);
  expect(server.copies).toEqual({});
  expect(server.signedIn).toBeNull();
});

test('erase this device: asked first, then the app starts as new; what the account saved comes back on signing in', async ({ page }) => {
  await fakeAccounts(page, SAM, { state: state({ profiles: [profileOf(SAM, 'Sam')] }) });
  await signIn(page);
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await failPuzzle(page);
  await hide(page);
  await expect.poll(async () => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ct.fake')!).copies).length), { timeout: 20_000 }).toBe(1);
  await page.evaluate(() => Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }));
  await openApp(page, '#/progress/more/data');
  await page.getByTestId('erase-device').click();
  await page.getByTestId('erase-device-cancel').click();
  expect(await attemptsOnDevice(page)).toBe(1);
  await page.getByTestId('erase-device').click();
  await page.getByTestId('erase-device-confirm').click();
  // As new: the welcome screen, and after it the tour.
  await expect(page.getByTestId('welcome')).toBeVisible({ timeout: 20_000 });
  expect(await attemptsOnDevice(page)).toBe(0);
  expect(await page.evaluate(() => [localStorage.getItem('ct.tour'), localStorage.getItem('ct.guest'), localStorage.getItem('ct.access')])).toEqual([null, null, null]);
  await page.getByTestId('tour-have-account').click();
  await openApp(page, '#/practice');
  await expect(page.getByTestId('practice-home')).toContainText('1 in the queue', { timeout: 30_000 });
});

test('a guest erases the device and starts as new', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await failPuzzle(page);
  await openApp(page, '#/progress/more/data');
  await page.getByTestId('erase-device').click();
  await page.getByTestId('erase-device-confirm').click();
  await expect(page.getByTestId('welcome')).toBeVisible({ timeout: 20_000 });
  expect(await attemptsOnDevice(page)).toBe(0);
  await page.getByTestId('tour-try').click();
  await expect(page.getByTestId('tour-step')).toHaveAttribute('data-step', '2');
});

test('a new person: Today offers ten minutes, promises nothing from games they do not have, and its options read plainly', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await expect(page.getByTestId('today-length')).toHaveText('10 min');
  await expect(page.getByTestId('block-apply')).not.toContainText('own games');
  await expect(page.getByTestId('block-review')).toContainText('nothing due');
  await expect(page.getByTestId('block-review')).not.toContainText('skipped');
  const options = page.getByTestId('today-options');
  await expect(options.locator('summary')).toHaveText('Session length');
  await options.locator('summary').click();
  await expect(options).toContainText('Skip what you know');
  await expect(options).not.toContainText(/baseline/i);
  // A length chosen is kept.
  await options.getByRole('button', { name: '20 min' }).click();
  await expect(page.getByTestId('today-length')).toHaveText('20 min');
  await page.reload();
  await expect(page.getByTestId('today-length')).toHaveText('20 min');
});

test('the admin is offered fifteen minutes (ADR-070)', async ({ page }) => {
  await fakeAccounts(page, ADMIN, { state: state({ profiles: [profileOf(ADMIN, 'Kyran')] }) });
  await signIn(page);
  await openApp(page, '#/today');
  await expect(page.getByTestId('today-length')).toHaveText('15 min');
});

test('a new person\'s Practice has one row for their own games, offering the link, and says nothing of what is untested', async ({ page }) => {
  await mockChessCom(page);
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await openApp(page, '#/practice');
  const home = page.getByTestId('practice-home');
  await expect(home).not.toContainText('Untested');
  await expect(home).not.toContainText('Appears once your games');
  await expect(page.getByTestId('practice-move')).toHaveCount(0);
  await expect(page.getByTestId('practice-sense')).toHaveCount(0);
  await expect(page.getByTestId('practice-own')).toHaveCount(0);
  await expect(page.getByTestId('practice-link-games')).toContainText('Link Chess.com');
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
  // Linked, and no game read yet: one row saying so.
  await page.getByTestId('practice-link-games').click();
  await page.getByTestId('chesscom-change').click();
  await page.getByTestId('chesscom-input').fill('samplays');
  await page.getByTestId('chesscom-check').click();
  await page.getByTestId('chesscom-confirm').click();
  await openApp(page, '#/practice');
  await expect(page.getByTestId('practice-link-games')).toHaveCount(0);
  await expect(page.getByTestId('practice-games-wait')).toBeVisible();
});

test('a new person\'s Progress is one card with a way to start; cards appear once they have something in them', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await openApp(page, '#/progress/all');
  const home = page.getByTestId('progress-home');
  await expect(page.getByTestId('progress-start')).toContainText('Nothing to show yet');
  await expect(home).not.toContainText(/No .* yet/);
  for (const id of ['card-danger', 'card-ownmove', 'card-spot-chances', 'card-unseen', 'card-coverage', 'card-activity', 'card-ratings']) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.getByTestId('progress-link-games')).toContainText('Link Chess.com');
  await expect(page.getByTestId('progress-more')).toBeVisible();
  await page.getByTestId('progress-start').getByRole('link', { name: 'Start today’s training' }).click();
  await expect(page.getByTestId('today')).toBeVisible();
  // One puzzle answered: the puzzle card and the learning cards are there, the own-game cards are not.
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await failPuzzle(page);
  await openApp(page, '#/progress/all');
  await expect(page.getByTestId('progress-start')).toHaveCount(0);
  await expect(page.getByTestId('card-unseen')).toContainText('0 of 1');
  await expect(page.getByTestId('card-coverage')).toContainText('Topics passed');
  await expect(page.getByTestId('card-activity')).toBeVisible();
  for (const id of ['card-danger', 'card-ownmove', 'card-spot-chances']) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(home).toContainText('New positions only');
  await expect(home).not.toContainText(/first looks/i);
  await expect(home).not.toContainText('Concept checks');
});

test('a lesson says which book it is from, its year, and that the words are the book\'s', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await openApp(page, '#/learn/safety.hanging-pieces');
  await page.getByTestId('start-lesson').nth(1).click();
  await expect(page.getByTestId('lesson')).toContainText('Edward Lasker, 1918, in the book’s words');
});

test('a guest who signs in with a blocked address sees the blocked screen once, and can go on as the guest they were', async ({ page }) => {
  await fakeAccounts(page, EVE);
  await tourToToday(page);
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await failPuzzle(page);
  await openApp(page, '#/account');
  let loads = 0;
  page.on('load', () => loads++);
  await page.getByTestId('keep-sign-in').click();
  await expect(page.getByTestId('blocked')).toContainText(EVE);
  // It stays: no reloading over and over.
  await page.waitForTimeout(2500);
  expect(loads).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('blocked')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('blocked')).toBeVisible();
  await page.getByTestId('blocked-leave').click();
  await openApp(page, '#/practice');
  await expect(page.getByTestId('practice-home')).toContainText('1 in the queue');
  await openApp(page, '#/account');
  await expect(page.getByTestId('account')).toContainText('Not signed in');
});

test('a guest signing in starts the app again once, not twice', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await openApp(page, '#/account');
  let loads = 0;
  page.on('load', () => loads++);
  await page.getByTestId('keep-sign-in').click();
  await expect(page.getByTestId('account')).toContainText(SAM, { timeout: 20_000 });
  await page.waitForTimeout(2500);
  expect(loads).toBe(1);
  await expect(page.getByTestId('account')).toContainText(SAM);
});

test('a browser that will not even let storage be read still shows a page, never nothing', async ({ page }) => {
  // The stand-in server is read through its own handle before storage starts refusing.
  await page.addInitScript(() => {
    const real = window.localStorage;
    const kept = new Map<string, string>([['ct.fake', JSON.stringify({ signedIn: null, admins: [], blocked: [], profiles: [], copies: {}, usage: {} })]]);
    let asked = 0;
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        // The account layer's first look (is the stand-in on?) is let through; after that every read of storage throws.
        if (asked++ < 1) return { getItem: (k: string) => kept.get(k) ?? null, setItem: () => {}, removeItem: () => {}, key: () => null, length: 0, clear: () => {} };
        void real;
        throw new DOMException('The operation is insecure.', 'SecurityError');
      },
    });
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect(page.getByTestId('welcome').or(page.getByTestId('today'))).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#root')).not.toBeEmpty();
  expect(errors).toEqual([]);
});

test('a browser with no database to keep anything in: the welcome screen says the app cannot run here, and does not start', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await page.addInitScript(() => {
    const open = () => {
      throw new DOMException('A mutation operation was attempted on a database that did not allow mutations.', 'InvalidStateError');
    };
    Object.defineProperty(IDBFactory.prototype, 'open', { configurable: true, value: open });
  });
  await page.goto('./');
  await expect(page.getByTestId('welcome')).toBeVisible();
  await expect(page.getByTestId('storage-none')).toContainText('cannot keep anything');
  await expect(page.getByTestId('tour-try')).toBeDisabled();
});

test('someone who leaves in the middle of the tour is counted, with how far they got', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await page.goto('./');
  await page.getByTestId('tour-try').click();
  await expect(page.getByTestId('tour-step')).toHaveAttribute('data-step', '2');
  await hide(page);
  const rows = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('ct.fake')!).usage) as Record<string, unknown>[]);
  await expect.poll(async () => (await rows()).map((r) => [r.guest, r.tour, r.answers]), { timeout: 20_000 }).toEqual([[true, 2, 0]]);
});

test('someone with no Chess.com name is never told it is a play day and has no "Play a game"; with a name linked the button is there', async ({ page }) => {
  await mockChessCom(page);
  // Two trainings on the two days before today: the day a play day would be suggested.
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await page.evaluate(async () => {
    const guest = localStorage.getItem('ct.guest');
    const name = `chess-trainer:guest-${guest}`;
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open(name);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('sessions', 'readwrite');
        const day = (back: number) => {
          const d = new Date(Date.now() - back * 86_400_000);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        };
        for (const back of [1, 2]) {
          const at = Date.now() - back * 86_400_000;
          tx.objectStore('sessions').put({ id: `seed-${back}`, kind: 'study', date: day(back), createdAt: at, updatedAt: at, budgetMin: 10, status: 'done', plannerVersion: 'planner-v3', blocks: [] });
        }
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
      };
    });
  });
  await page.reload();
  await expect(page.getByTestId('today-card')).toContainText('Today’s training');
  await expect(page.getByTestId('today-card')).not.toContainText('play day');
  await expect(page.getByTestId('start-play')).toHaveCount(0);
  // The filled block is the training, with its button in it.
  await expect(page.getByTestId('today-card')).toHaveAttribute('data-kind', 'study');
  await expect(page.getByTestId('today-card').getByTestId('start-session')).toHaveText('Start training');
  // The length stays ten minutes on a later day, until the person chooses another.
  await expect(page.getByTestId('today-length')).toHaveText('10 min');
  // With a Chess.com name the play day is offered as before.
  await openApp(page, '#/account');
  await page.getByTestId('chesscom-change').click();
  await page.getByTestId('chesscom-input').fill('samplays');
  await page.getByTestId('chesscom-check').click();
  await page.getByTestId('chesscom-confirm').click();
  await openApp(page, '#/today');
  await expect(page.getByTestId('start-play')).toBeVisible();
});

test('a started training does not promise games the person has not got', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await page.getByTestId('start-session').click();
  await expect(page.getByTestId('end-block')).toBeVisible();
  await openApp(page, '#/today');
  await expect(page.getByTestId('resume-session')).toBeVisible();
  await expect(page.getByTestId('block-apply')).not.toContainText('own games');
});

test('What is saved has an address of its own, for someone who has never opened the app', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await page.goto('./#/about');
  await expect(page.getByTestId('what-is-saved')).toContainText('What is counted');
  await expect(page.getByTestId('what-is-saved')).toContainText('how far the tour got');
  await expect(page.getByTestId('what-is-saved')).toContainText('whether games from Chess.com or Lichess are linked');
  await expect(page.getByTestId('what-is-saved')).toContainText('not affiliated with Chess.com or Lichess');
  await page.getByTestId('about-back').click();
  await expect(page.getByTestId('welcome')).toContainText('A daily count of use is kept');
});

test('a guest deletes the counts kept for the browser', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await hide(page);
  const rows = () => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ct.fake')!).usage).length);
  await expect.poll(rows, { timeout: 20_000 }).toBe(1);
  await page.evaluate(() => Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }));
  await openApp(page, '#/about');
  await page.getByTestId('delete-counts').click();
  await expect(page.getByTestId('counts-deleted')).toBeVisible();
  expect(await rows()).toBe(0);
});

test('a position opened and left unanswered does not empty Progress', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  await openApp(page, '#/progress/all');
  await expect(page.getByTestId('progress-start')).toBeVisible();
  await expect(page.getByTestId('progress-home')).not.toContainText('New positions only');
});

test('an account whose database cannot be opened is told so, with a way to try again, not left on a blank page', async ({ page }) => {
  await fakeAccounts(page, SAM, { state: state({ profiles: [profileOf(SAM, 'Sam')] }) });
  await page.addInitScript(() => {
    Object.defineProperty(IDBFactory.prototype, 'open', { configurable: true, value: () => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    } });
  });
  await page.goto('./');
  await page.getByTestId('tour-have-account').click();
  await expect(page.getByTestId('open-error')).toContainText('could not open');
  await expect(page.getByTestId('open-error').getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('the tour can be gone through with the keyboard alone, and says what happens', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'a keyboard is a desktop matter');
  await fakeAccounts(page, SAM);
  await page.goto('./');
  await page.getByTestId('tour-try').focus();
  await page.keyboard.press('Enter');
  const step = page.getByTestId('tour-step');
  await expect(step).toHaveAttribute('data-step', '2');
  // The step's heading has the focus, the board says where the pieces are, and what is said is announced.
  await expect(page.locator('h1.tour-ask')).toBeFocused();
  await expect(step.locator('.board')).toHaveAttribute('aria-label', /White: king g2, queen e2/);
  await expect(step.locator('.tour-say')).toHaveAttribute('role', 'status');
  await page.getByTestId('tour-show').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('tour-solved')).toHaveText('Checkmate.');
  await page.getByTestId('tour-continue').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'How much chess have you played?' })).toBeFocused();
  await page.getByTestId('tour-played-rules').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Ten minutes a day' })).toBeFocused();
  await page.getByTestId('tour-continue').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Keep your progress' })).toBeFocused();
  await page.getByTestId('tour-sign-in-later').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Where do you play?' })).toBeFocused();
  // Typing in the name field keeps the focus in it.
  await page.getByTestId('chesscom-input').fill('sam');
  await page.getByTestId('chesscom-input').press('x');
  await expect(page.getByTestId('chesscom-input')).toBeFocused();
  await page.getByTestId('chesscom-skip').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('today')).toBeVisible();
});

test('after a wrong move the two buttons share one row (a style added for the admin page once stacked them)', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await failPuzzle(page);
  const show = await page.getByRole('button', { name: 'Show the answer' }).boundingBox();
  const again = await page.getByRole('button', { name: 'Try again' }).boundingBox();
  // In one row: their middles are level (the two are of different heights).
  expect(Math.abs(show!.y + show!.height / 2 - (again!.y + again!.height / 2))).toBeLessThan(3);
  expect(again!.x).toBeGreaterThan(show!.x + show!.width - 1);
});

test('a lesson\'s clock counts up and never says the time is up; inside a training the topic page does not offer its check', async ({ page }) => {
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await page.getByTestId('start-session').click();
  await expect(page.getByTestId('hand-lesson')).toBeVisible();
  await expect(page.getByTestId('block-clock')).toHaveAttribute('aria-label', 'Time spent in this part');
  await expect(page.getByTestId('block-clock')).toHaveAttribute('data-up', 'false');
  await expect(page.getByTestId('end-block')).toHaveText('Next part');
  await expect(page.getByTestId('start-check')).toHaveCount(0);
});

test('the Chess.com step takes the name as people paste it, and a slow Chess.com is said in plain words', async ({ page }) => {
  await mockChessCom(page);
  await page.route('**/api.chess.com/pub/player/slowpoke', (r) => r.abort('timedout'));
  await fakeAccounts(page, SAM);
  await tourToToday(page);
  await openApp(page, '#/account');
  await page.getByTestId('chesscom-change').click();
  await page.getByTestId('chesscom-input').fill('https://www.chess.com/member/SamPlays');
  await page.getByTestId('chesscom-check').click();
  await expect(page.getByTestId('chesscom-found')).toContainText('samplays');
  await page.getByTestId('chesscom-not-me').click();
  await page.getByTestId('chesscom-input').fill('@SamPlays ');
  await page.getByTestId('chesscom-check').click();
  await expect(page.getByTestId('chesscom-found')).toContainText('samplays');
  await page.getByTestId('chesscom-not-me').click();
  await page.getByTestId('chesscom-input').fill('slowpoke');
  await page.getByTestId('chesscom-check').click();
  await expect(page.getByTestId('chesscom-error')).toHaveText('Chess.com could not be reached. Check the connection and try again.');
});
