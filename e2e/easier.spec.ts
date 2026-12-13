/**
 * ADR-067: a start that is easy for someone new, a test that says what it is and brings its
 * lesson back when it was not passed, and one harder position to end a session.
 */
import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { legalDests, positionFromFen } from '../src/chess/rules';
import { openApp, playMove, solvePuzzle } from './helpers';

const RATING = new Map<string, number>((JSON.parse(readFileSync('public/packs/lichess-core.json', 'utf8')) as { id: string; rating: number }[]).map((p) => [p.id, p.rating]));
const ratingOnScreen = async (page: Page) => RATING.get((await page.getByTestId('puzzle').getAttribute('data-puzzle-id'))!)!;

/** Ends the session's parts up to `until` by the bar's button, tapping again when the tap guard swallowed a tap. */
async function skipTo(page: Page, until: string) {
  const run = page.getByTestId('session-run');
  for (const part of ['review', 'learn', 'apply']) {
    if ((await run.getAttribute('data-block')) === until) return;
    if ((await run.getAttribute('data-block')) !== part) continue;
    await expect(async () => {
      await page.getByTestId('end-block').click({ timeout: 2_000 });
      await expect(run).not.toHaveAttribute('data-block', part, { timeout: 5_000 });
    }).toPass({ timeout: 20_000 });
  }
  await expect(run).toHaveAttribute('data-block', until);
}

test('someone new is asked easy puzzles first, and harder ones quickly when they solve them', async ({ page }) => {
  await openApp(page, '#/practice/run?concept=mate.in-two');
  const asked: number[] = [];
  for (let i = 0; i < 5; i++) {
    asked.push(await ratingOnScreen(page));
    await solvePuzzle(page);
    await page.getByTestId('next').click();
    await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  }
  console.log('asked', asked);
  // The level starts at 800 and the first puzzle 200 under it; everyone used to begin at about 1050.
  expect(asked[0]).toBeLessThanOrEqual(660);
  expect(asked[0]).toBeGreaterThanOrEqual(500);
  // Four solved in a row: the fifth is well above where the person started.
  expect(asked[4]).toBeGreaterThanOrEqual(1100);
  for (let i = 1; i < asked.length; i++) expect(asked[i]!, `puzzle ${i + 1} of ${asked}`).toBeGreaterThan(asked[i - 1]!);
});

test('a session ends with one harder position, which says so, under no "time is up"', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 3, 9, 0, 0) });
  await openApp(page, '#/today');
  await page.getByTestId('start-session').click();
  await skipTo(page, 'test');
  // A mixed position; the part's minutes run out while it is on screen.
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  await expect(page.getByTestId('run-note')).toHaveCount(0);
  const before = await ratingOnScreen(page);
  await page.clock.runFor(6 * 60_000);
  await expect(page.getByTestId('time-up')).toBeVisible();
  await solvePuzzle(page);
  await page.getByTestId('next').click();

  // Not the summary yet: the last one, harder than the level, and it says so.
  await expect(page.getByTestId('run-note')).toHaveText('Last one, harder');
  await expect(page.getByTestId('time-up')).toHaveCount(0);
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  const last = await ratingOnScreen(page);
  console.log('mixed', before, 'last', last);
  expect(last).toBeGreaterThanOrEqual(before + 100);
  await solvePuzzle(page);
  await page.getByTestId('next').click();
  await expect(page.getByTestId('summary')).toBeVisible();
  await expect(page.getByTestId('summary-unseen')).toHaveText('2 of 2 solved first try');
});

test('a test that was not passed: what was missed is shown, it can be tried again, and the lesson comes back before the test does', async ({ page, context }) => {
  await page.clock.install({ time: new Date(2026, 11, 3, 9, 0, 0) });
  const id = 'endgame.opposition';
  await openApp(page, `#/learn/${id}`);
  const more = page.getByTestId('more-lessons');
  if ((await more.getAttribute('open')) === null) await more.locator('summary').click();
  const popup = context.waitForEvent('page');
  await page.getByTestId('open-link').first().click();
  await (await popup).close();
  await page.getByTestId('mark-done').click();
  await expect(page.getByTestId('concept-stage')).toHaveText('Marked done by you · test due');

  // The next day's session: the test is named, says what it is and waits.
  await page.clock.setSystemTime(new Date(2026, 11, 4, 9, 0, 0));
  await page.goto('./#/today');
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  await page.getByTestId('start-session').click();
  await skipTo(page, 'test');
  const intro = page.getByTestId('test-intro');
  await expect(intro).toContainText('King and pawn endings: the opposition');
  await expect(intro).toContainText('5 endings against the best defence, no help. 4 right passes.');
  await expect(page.getByTestId('test-intro-when')).toHaveText(/You marked the lesson done on (3 December|December 3)\./);
  await expect(page.getByTestId('kpk-drill')).toHaveCount(0);
  await page.getByTestId('test-start').click();

  // Five endings, each lost by a move that lets the result go.
  const drill = page.getByTestId('kpk-drill');
  for (let i = 0; i < 5; i++) {
    await expect(page.getByTestId('run-note')).toHaveText(`Test ${i + 1} of 5`);
    await expect(drill).toHaveAttribute('data-done', 'false');
    await expect(drill).not.toHaveAttribute('data-keeping', '');
    const fen = (await drill.getAttribute('data-fen'))!;
    const keeping = (await drill.getAttribute('data-keeping'))!.split(' ');
    const wrong = [...legalDests(positionFromFen(fen))].flatMap(([from, tos]) => tos.map((to) => `${from}${to}`)).find((u) => !keeping.includes(u) && !/[18]$/.test(u))!;
    expect(wrong, `a move that lets the result go in ${fen}`).toBeTruthy();
    await playMove(page, wrong);
    await expect(page.getByTestId('kpk-verdict')).toHaveAttribute('data-ok', 'false');
    // The position the move was played in, the move, and every move that kept the result.
    await expect(drill.locator('.board')).toHaveAttribute('data-fen', fen);
    await expect(drill.locator('.board')).toHaveAttribute('data-arrows', [`you:${wrong}`, ...keeping.map((k) => `best:${k}`)].join(' '));
    if (i === 0) {
      // A second go, in a test too; it is not recorded and the test goes on from where it was.
      await page.getByTestId('kpk-retry').click();
      await expect(drill).toHaveAttribute('data-done', 'false');
      await expect(drill).toHaveAttribute('data-fen', fen);
      await expect(drill.locator('.board')).toHaveAttribute('data-arrows', '');
      await playMove(page, wrong);
      await expect(page.getByTestId('kpk-verdict')).toHaveAttribute('data-ok', 'false');
    }
    await page.getByTestId('kpk-next').click();
  }
  const result = page.getByTestId('check-result');
  await expect(result).toHaveAttribute('data-passed', 'false');
  await expect(result).toContainText('0 of 5');
  await expect(result).toContainText('It needs 4 of 5.');
  await page.getByTestId('check-done').click();

  // The topic says so, with the lesson as the thing to do.
  await page.goto(`./#/learn/${id}`);
  await expect(page.getByTestId('concept-stage')).toHaveText('Test not passed, 0 of 5 · the lesson again, then the test');
  await expect(page.getByTestId('start-lesson').first()).toHaveText('Start the lesson');
  await expect(page.getByTestId('start-check')).toHaveText('Take the test');

  // A day later the plan teaches it again and the test is not asked: the session's test part has no test to begin.
  await page.clock.setSystemTime(new Date(2026, 11, 5, 9, 0, 0));
  await page.goto('./#/today');
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('block-learn')).toContainText('King and pawn endings: the opposition');
  await page.getByTestId('start-session').click();
  const run = page.getByTestId('session-run');
  await skipTo(page, 'learn');
  await expect(run).toHaveAttribute('data-block', 'learn');
  // The lesson is open, under the reason it is back; not "Lesson studied".
  await expect(page.getByTestId('learn-complete')).toHaveCount(0);
  await expect(run).toContainText('Its test was not passed');
  // Since ADR-085 the opposition's lesson is Wikipedia's: a lesson back after a test opens on its positions.
  await expect(page.locator('[data-testid=lesson],[data-testid=topic-read],[data-testid=hand-lesson]').first()).toBeVisible();
  await skipTo(page, 'test');
  await expect(page.getByTestId('test-intro')).toHaveCount(0);
  await expect(page.locator('[data-testid=puzzle],[data-testid=sense-drill]')).toBeVisible();
});

test('"Not today" puts a test off: mixed positions follow and the test is offered again the next day', async ({ page, context }) => {
  await page.clock.install({ time: new Date(2026, 11, 3, 9, 0, 0) });
  await openApp(page, '#/learn/safety.hanging-pieces');
  const more = page.getByTestId('more-lessons');
  if ((await more.getAttribute('open')) === null) await more.locator('summary').click();
  const popup = context.waitForEvent('page');
  await page.getByTestId('open-link').first().click();
  await (await popup).close();
  await page.getByTestId('mark-done').click();
  for (const day of [4, 5]) {
    await page.clock.setSystemTime(new Date(2026, 11, day, 9, 0, 0));
    await page.goto('./#/today');
    await page.reload();
    await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
    await page.getByTestId('start-session').click();
    await skipTo(page, 'test');
    await expect(page.getByTestId('test-intro')).toContainText('Hanging pieces');
    await page.getByTestId('test-later').click();
    await expect(page.getByTestId('test-intro')).toHaveCount(0);
    await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
    await expect(page.getByTestId('run-note')).toHaveCount(0);
    // The app is left before the day changes (a run screen still open would count its seconds on the new day).
    await page.goto('./#/learn');
    await expect(page.getByTestId('learn-home')).toBeVisible();
  }
});
