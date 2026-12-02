import { expect, test, type Page } from '@playwright/test';
import { legalDests, positionFromFen } from '../src/chess/rules';
import { playMove, playUntilAccepted, solvePuzzle } from '../e2e/helpers';
import { churnFor, clones, flipOffOn, hideShow, measured, mockChessCom, openApp, setUsername, store, waitMeasured, watch, watched } from './lib';

async function everything(page: Page, ms = 5000) {
  const c1 = await churnFor(page, ms);
  await page.clock.fastForward(61_000);
  await hideShow(page);
  await flipOffOn(page);
  await page.clock.fastForward(61_000);
  const c2 = await churnFor(page, 1500);
  return { before: c1.before, after: c2.after, total: c2.total };
}

async function still(page: Page, what: string) {
  const states = await watched(page);
  expect(states, `${what}: ${JSON.stringify(states, null, 1)}`).toHaveLength(1);
}

test('a whole study session under churn: the test that leads the day, the card after it, the lesson, practice (own-game question, puzzle), the last harder position; clocks run out; nothing moves, everything is recorded once', async ({ page, context }) => {
  test.setTimeout(420_000);
  // The evening before: a linked lesson is marked as finished, so its check is due in today's test.
  await page.clock.install({ time: new Date(2026, 10, 9, 20, 0, 0) });
  await mockChessCom(page, clones(900));
  await openApp(page, '#/learn/safety.hanging-pieces');
  const popup = context.waitForEvent('page');
  await openMoreLessons(page);
  await page.getByTestId('open-link').first().click();
  await (await popup).close();
  await page.getByTestId('mark-done').click();
  await expect(page.getByTestId('concept-stage')).toHaveText('Marked done by you · test due');

  await page.clock.setSystemTime(new Date(2026, 10, 10, 9, 0, 0));
  await openApp(page, '#/progress/all');
  await setUsername(page);
  await waitMeasured(page, 20);
  await page.goto('./#/today');
  await page.getByTestId('start-session').click();
  const run = page.getByTestId('session-run');
  let c: Awaited<ReturnType<typeof everything>>;
  // The test for yesterday's lesson leads the day (ADR-070). It is named and waits to be begun
  // (ADR-067); it holds under churn like any other screen.
  await expect(run).toHaveAttribute('data-block', 'test');
  await expect(page.getByTestId('test-intro')).toBeVisible();
  await watch(page);
  await everything(page, 1500);
  await expect(page.getByTestId('test-intro')).toBeVisible();
  await page.getByTestId('test-start').click();
  await expect(page.getByTestId('run-note')).toHaveText('Test 1 of 5');
  const puzzle = page.getByTestId('puzzle');
  for (let i = 0; i < 2; i++) {
    await solvePuzzle(page);
    await page.getByTestId('next').click();
  }
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  await watch(page);
  c = await everything(page);
  expect(c.after).toBeGreaterThan(c.before + 3);
  await page.clock.runFor(8 * 60_000); // the test block's minutes run out mid-check
  // A topic's test is five positions however long the block is: its clock never says the time is up (ADR-067).
  await expect(page.getByTestId('time-up')).toHaveCount(0);
  await still(page, 'third check position, block minutes used up');
  for (let i = 0; i < 3; i++) {
    await solvePuzzle(page);
    await page.getByTestId('next').click();
  }
  await expect(page.getByTestId('check-result')).toHaveAttribute('data-passed', 'true');
  await watch(page);
  await everything(page, 2000);
  await still(page, 'check result');
  await page.getByTestId('check-done').click();

  // The part's minutes are used up: the run stops on the card between two parts, and stays on it.
  const between = page.getByTestId('between');
  await expect(between).toHaveAttribute('data-next', 'learn');
  await everything(page, 2000);
  await expect(between).toContainText('Test passed');
  await expect(page.locator('[data-testid=puzzle],[data-testid=sense-drill],[data-testid=lesson]')).toHaveCount(0);
  await page.getByTestId('between-continue').click();

  await expect(run).toHaveAttribute('data-block', 'learn');
  // The block opens on the lesson itself when one is stored on the device, else on the concept page.
  await expect(page.locator('[data-testid=lesson], .concept').first()).toBeVisible();
  await page.getByTestId('end-block').click();

  // Practice: a question from the learner's own games. No card follows "Next part".
  await expect(run).toHaveAttribute('data-block', 'apply');
  const sense = page.getByTestId('sense-drill');
  await expect(sense).toHaveAttribute('data-phase', 'ask');
  await watch(page);
  c = await everything(page);
  expect(c.after).toBeGreaterThan(c.before + 3);
  await still(page, 'apply sense question');
  await page.getByTestId('sense-no').click();
  await expect(page.getByTestId('sense-verdict')).toBeVisible();
  await watch(page);
  await everything(page, 2000);
  await still(page, 'apply sense verdict');
  await page.getByTestId('sense-next').click();

  // Practice: a puzzle on the concept; the block's minutes run out while it is on screen.
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  await watch(page);
  c = await everything(page);
  expect(c.after).toBeGreaterThan(c.before + 3);
  await page.clock.runFor(20 * 60_000);
  await expect(page.getByTestId('time-up')).toBeVisible();
  await still(page, 'apply puzzle, time up');
  await solvePuzzle(page);
  await page.getByTestId('next').click();

  // The practice was the last part: one harder position closes the day, and holds like the rest.
  await expect(page.getByTestId('run-note')).toHaveText('Last one, harder');
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  await watch(page);
  c = await everything(page);
  expect(c.after).toBeGreaterThan(c.before + 3);
  await still(page, 'the last, harder position');
  await solvePuzzle(page);
  await page.getByTestId('next').click();
  await expect(page.getByTestId('summary')).toBeVisible();

  const attempts = await store(page, 'attempts');
  const events = await store(page, 'lessonEvents');
  console.log(attempts.map((a) => `${a.context}/${a.exerciseKind}/${a.outcome}`).join(', '));
  expect(attempts.filter((a) => a.outcome === 'skipped'), 'nothing was swapped out').toHaveLength(0);
  expect(new Set(attempts.map((a) => a.exerciseId)).size).toBe(attempts.length);
  expect(attempts.filter((a) => a.context === 'check')).toHaveLength(5);
  expect(events.filter((e) => e.type === 'check-passed')).toHaveLength(1);
  expect(attempts).toHaveLength(8);
});

test('midnight passes while a session question is on screen', async ({ page }) => {
  await mockChessCom(page, clones(300));
  await page.clock.install({ time: new Date(2026, 10, 10, 23, 56, 30) });
  await openApp(page, '#/progress/all');
  await setUsername(page);
  await waitMeasured(page, 20);
  await page.goto('./#/today');
  await page.getByTestId('start-session').click();
  const run = page.getByTestId('session-run');
  await expect(run).toHaveAttribute('data-block', 'learn');
  await page.getByTestId('end-block').click();
  await expect(run).toHaveAttribute('data-block', 'apply');
  await expect(page.getByTestId('sense-drill')).toHaveAttribute('data-phase', 'ask');
  await watch(page);
  await page.clock.runFor(6 * 60_000);
  const c = await churnFor(page, 3000);
  expect(c.after).toBeGreaterThan(c.before);
  expect(new Date(await page.evaluate(() => Date.now())).getDate()).toBe(11);
  await still(page, 'apply sense question across midnight');
  await page.getByTestId('sense-no').click();
  await expect(page.getByTestId('sense-verdict')).toBeVisible();
  await page.getByTestId('sense-next').click();
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  const sessions = await store(page, 'sessions');
  expect(sessions).toHaveLength(1);
  expect((await store(page, 'attempts')).filter((a) => a.sessionId === sessions[0].id && a.exerciseKind === 'sense')).toHaveLength(1);
  // Today still knows the session.
  await page.goto('./#/today');
  await expect(page.getByTestId('resume-session')).toBeVisible();
});

test('play day: the reflection being typed survives churn, clock ticks, midnight, offline and app switches', async ({ page }) => {
  await mockChessCom(page, clones(300));
  await page.clock.install({ time: new Date(2026, 10, 10, 23, 57, 0) });
  await openApp(page, '#/progress/all');
  await setUsername(page);
  await waitMeasured(page, 10);
  await page.goto('./#/today');
  await page.getByTestId('start-play').click();
  await page.getByTestId('game-finished').click();
  await expect(page.getByTestId('session-run')).toHaveAttribute('data-block', 'reflect');
  await page.getByTestId('result-loss').click();
  await page.getByTestId('color-black').click();
  await page.getByTestId('turning-point').fill('Move 14: I took the pawn and lost the knight');
  await page.getByTestId('next-time').pressSequentially('Look at what the move');
  const c = await everything(page);
  expect(c.after).toBeGreaterThan(c.before + 3);
  await page.clock.runFor(5 * 60_000);
  await page.getByTestId('next-time').pressSequentially(' leaves undefended');
  await expect(page.getByTestId('turning-point')).toHaveValue('Move 14: I took the pawn and lost the knight');
  await expect(page.getByTestId('next-time')).toHaveValue('Look at what the move leaves undefended');
  await expect(page.getByTestId('result-loss')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('color-black')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('save-reflection').click();
  // (What the screen shows after saving past midnight is a separate finding: 02-session-bugs.spec.ts.)
  await expect.poll(async () => (await store(page, 'gameJournal')).length).toBe(1);
  const journal = await store(page, 'gameJournal');
  expect(journal[0].nextTime).toBe('Look at what the move leaves undefended');
});

test('lesson step with a move to find, and the check started from the concept page, hold under churn', async ({ page }) => {
  await mockChessCom(page, clones(500));
  await page.clock.install({ time: new Date(2026, 10, 10, 9, 0, 0) });
  await openApp(page, '#/progress/all');
  await setUsername(page);
  await waitMeasured(page, 10);
  await page.goto('./#/learn/tactics.double-attack');
  await page.getByTestId('start-lesson').click();
  const lesson = page.getByTestId('lesson');
  const steps = Number(await lesson.getAttribute('data-steps'));
  const tryBox = page.getByTestId('lesson-try');
  let tried = false;
  for (let s = 1; s <= steps && !tried; s++) {
    await expect(lesson).toHaveAttribute('data-step', String(s));
    if (await tryBox.count()) {
      tried = true;
      // Make one wrong move first, so there is in-progress state (a mistake counted, a message shown).
      await watch(page);
      const c = await everything(page);
      expect(c.after).toBeGreaterThan(c.before + 3);
      await still(page, `lesson step ${s}`);
      const finished = async () => (await tryBox.getAttribute('data-finished')) === 'true';
      for (let i = 0; i < 6; i++) {
        if (await finished()) break;
        await playUntilAccepted(page, tryBox, (await tryBox.getAttribute('data-expected'))!, finished);
      }
      await expect(tryBox).toHaveAttribute('data-finished', 'true');
      await watch(page);
      await everything(page, 2000);
      await still(page, `lesson step ${s} finished`);
      expect((await store(page, 'attempts')).filter((a) => a.exerciseKind === 'lesson-try')).toHaveLength(1);
    }
    await page.getByTestId('lesson-next').click();
  }
  expect(tried).toBe(true);
  const stepNow = await lesson.getAttribute('data-step');
  await everything(page, 2000);
  expect(await lesson.getAttribute('data-step')).toBe(stepNow);

  // The check from the concept page.
  await page.goto('./#/learn/mate.in-one');
  await page.getByTestId('start-check').click();
  const puzzle = page.getByTestId('puzzle');
  for (let i = 0; i < 2; i++) { await solvePuzzle(page); await page.getByTestId('next').click(); }
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  await watch(page);
  const c = await everything(page);
  expect(c.after).toBeGreaterThan(c.before + 3);
  expect(c.after).toBeLessThan(c.total);
  await still(page, 'check position 3');
  for (let i = 0; i < 3; i++) { await solvePuzzle(page); await page.getByTestId('next').click(); }
  await expect(page.getByTestId('check-result')).toHaveAttribute('data-passed', 'true');
  await watch(page);
  await everything(page, 2000);
  await still(page, 'check result');
  expect((await store(page, 'lessonEvents')).filter((e) => e.type === 'check-passed')).toHaveLength(1);
  expect((await store(page, 'attempts')).filter((a) => a.context === 'check')).toHaveLength(5);
});

test('baseline, opening gap builder with a pending choice, opening recall, and "practise this again" hold under churn', async ({ page }) => {
  test.setTimeout(300_000);
  await mockChessCom(page, clones(700));
  await page.clock.install({ time: new Date(2026, 10, 10, 9, 0, 0) });
  await openApp(page, '#/progress/all');
  await setUsername(page);
  await waitMeasured(page, 10);

  await page.goto('./#/today/baseline');
  const puzzle = page.getByTestId('puzzle');
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  await watch(page);
  let c = await everything(page);
  expect(c.after).toBeGreaterThan(c.before + 3);
  await still(page, 'baseline position');
  await solvePuzzle(page);
  expect((await store(page, 'attempts')).filter((a) => a.context === 'diagnostic')).toHaveLength(1);

  await page.goto('./#/practice/openings');
  const builder = page.getByTestId('gap-builder');
  // With games on the device the first moves are read from them (ADR-046), so the builder asks
  // about the first position that has no move yet, whichever that is.
  await expect(builder).toBeVisible();
  const gapPath = (await builder.getAttribute('data-path'))!;
  const gapPos = positionFromFen((await builder.locator('.board').getAttribute('data-fen'))!);
  const [from, tos] = [...legalDests(gapPos)].find(([, t]) => t.length > 0)!;
  await playMove(page, `${from}${tos[0]}`);
  await expect(page.getByTestId('save-move')).toBeVisible();
  await watch(page);
  c = await everything(page);
  expect(c.after).toBeGreaterThan(c.before + 3);
  await still(page, 'gap builder with a pending choice');
  // The same position is still being asked, with the choice still pending.
  await expect(builder).toHaveAttribute('data-path', gapPath);
  await expect(page.getByTestId('save-move')).toBeVisible();
  await page.getByTestId('save-move').click();
  await expect(page.locator('[data-testid=repertoire-row] [data-source=hand]')).toHaveCount(1);
  await page.getByTestId('start-recall').click();
  const drill = page.getByTestId('opening-drill');
  await expect(drill).toHaveAttribute('data-done', 'false');
  const recall = (await drill.getAttribute('data-expected'))!;
  await watch(page);
  c = await everything(page);
  expect(c.after).toBeGreaterThan(c.before + 3);
  await still(page, 'opening recall');
  // The move asked for has not changed under the churn.
  await expect(drill).toHaveAttribute('data-expected', recall);
  await playMove(page, recall);
  await expect(page.getByTestId('drill-verdict')).toHaveAttribute('data-ok', 'true');
  expect((await store(page, 'attempts')).filter((a) => a.exerciseKind === 'opening')).toHaveLength(1);

  await page.goto('./#/progress/metric/puzzles');
  await page.getByTestId('view-unseen').click();
  await page.getByTestId('attempt-row').first().click();
  await page.getByRole('button', { name: 'Practise this again' }).click();
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  await watch(page);
  c = await everything(page);
  console.log('again churn', c);
  expect(c.after).toBeGreaterThan(c.before + 3);
  expect(c.after).toBeLessThan(c.total);
  await still(page, 'practise this again');
  await solvePuzzle(page);
});

test('session learn block: a lesson step with a move to find holds under churn and when the block clock runs out; the endgame check holds mid play-out', async ({ page }) => {
  test.setTimeout(300_000);
  await mockChessCom(page, clones(700));
  await page.clock.install({ time: new Date(2026, 10, 10, 9, 0, 0) });
  await openApp(page, '#/progress/all');
  await setUsername(page);
  await waitMeasured(page, 10);
  await page.goto('./#/today');
  await page.getByTestId('start-session').click();
  const run = page.getByTestId('session-run');
  await expect(run).toHaveAttribute('data-block', 'learn');
  // The lesson on the device opens with the block; there is no choice screen first.
  const lesson = page.getByTestId('lesson');
  const steps = Number(await lesson.getAttribute('data-steps'));
  const tryBox = page.getByTestId('lesson-try');
  let watchedOne = false;
  for (let s = 1; s <= steps; s++) {
    await expect(lesson).toHaveAttribute('data-step', String(s));
    if (await tryBox.count()) {
      if (!watchedOne) {
        watchedOne = true;
        await watch(page);
        const c = await everything(page);
        expect(c.after).toBeGreaterThan(c.before + 3);
        await page.clock.runFor(10 * 60_000); // the learn block's minutes run out
        // A lesson is read at the reader's pace: its clock counts up and never says the time is up (ADR-066).
        await expect(page.getByTestId('time-up')).toHaveCount(0);
        await expect(page.getByTestId('block-clock')).toHaveAttribute('data-up', 'false');
        await still(page, `session lesson step ${s}`);
      }
      const finished = async () => (await tryBox.getAttribute('data-finished')) === 'true';
      for (let i = 0; i < 6; i++) {
        if (await finished()) break;
        await playUntilAccepted(page, tryBox, (await tryBox.getAttribute('data-expected'))!, finished);
      }
      await expect(tryBox).toHaveAttribute('data-finished', 'true');
    }
    await page.getByTestId('lesson-next').click();
  }
  expect(watchedOne).toBe(true);
  await expect(page.getByTestId('learn-complete')).toBeVisible();
  const events = await store(page, 'lessonEvents');
  expect(events.filter((e) => e.type === 'local-completed')).toHaveLength(1);
  const tries = (await store(page, 'attempts')).filter((a) => a.exerciseKind === 'lesson-try');
  expect(new Set(tries.map((a) => a.exerciseId)).size).toBe(tries.length);
  await page.getByTestId('learn-continue').click();
  await expect(run).toHaveAttribute('data-block', 'apply');

  // The endgame check (exact play-outs) from the concept page, mid play-out.
  await page.goto('./#/learn/endgame.opposition');
  await page.getByTestId('start-check').click();
  const kpk = page.getByTestId('kpk-drill');
  await expect(kpk).toHaveAttribute('data-keeping', /.+/);
  await playMove(page, (await kpk.getAttribute('data-keeping'))!.split(' ')[0]!);
  await expect(kpk).toHaveAttribute('data-keeping', /.+/);
  const kicker = await page.getByTestId('run-note').textContent();
  await watch(page);
  const c = await everything(page);
  expect(c.after).toBeGreaterThan(c.before + 3);
  expect(c.after).toBeLessThan(c.total);
  await still(page, 'endgame check mid play-out');
  expect(await page.getByTestId('run-note').textContent()).toBe(kicker);
});

/** "More lessons" (links to other sites) is folded on a concept that has a lesson of its own (ADR-064). */
async function openMoreLessons(page: import('@playwright/test').Page) {
  const more = page.getByTestId('more-lessons');
  if ((await more.getAttribute('open')) === null) await more.locator('summary').click();
}
