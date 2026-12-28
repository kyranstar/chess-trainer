import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { failPuzzle, openApp, playMove, playUntilAccepted, solvePuzzle } from './helpers';

test('daily session: linked lesson -> apply -> mixed test (no check on the lesson day) -> summary -> progress, surviving a restart', async ({ page, context }) => {
  await openApp(page);
  await expect(page.getByTestId('today')).toHaveAttribute('data-state', 'unplanned');

  // The plan is honest before anything is recorded.
  await expect(page.getByTestId('block-review')).toHaveAttribute('data-status', 'skipped');
  await expect(page.getByTestId('block-learn')).toContainText('Hanging pieces');
  await page.getByTestId('start-session').click();

  // Learn: the lesson stored on the device opens at once, with no page of choices first.
  await expect(page.getByTestId('session-run')).toHaveAttribute('data-block', 'learn');
  await expect(page.getByTestId('hand-lesson')).toBeVisible();
  // Leaving it shows the other ways to study: here a linked course. Opening the link is not completion.
  await page.getByTestId('lesson-exit').click();
  // Opened and left: started, not studied.
  await expect(page.getByTestId('concept-stage')).toHaveText('Started');
  await expect(page.getByTestId('return-card')).toHaveCount(0);
  const popup = context.waitForEvent('page');
  await openMoreLessons(page);
  await page.getByTestId('open-link').first().click();
  await (await popup).close();
  await expect(page.getByTestId('concept-stage')).toHaveText('Started');
  await page.getByTestId('mark-done').click();
  await expect(page.getByTestId('concept-stage')).toHaveText('Marked done by you · test due');
  await page.getByTestId('learn-continue').click();

  // Apply: new positions on the concept, solved on the real board.
  await expect(page.getByTestId('session-run')).toHaveAttribute('data-block', 'apply');
  // The concept just studied is not named over the position: whose move it is, and no more (ADR-054).
  await expect(page.getByTestId('puzzle').locator('.say')).toHaveText(/^(White|Black) to move$/);
  await solvePuzzle(page);
  await expect(page.getByTestId('verdict-solved')).toContainText('Solved first try');
  // Once solved, what it was about is said.
  await expect(page.getByTestId('about')).toContainText(/Hanging piece.*, rated \d+/);
  await page.getByTestId('end-block').click();

  // Test: no check on the day of the lesson. The mixed test starts at once; miss one on
  // purpose: it must be recorded as a miss and queued for review.
  await expect(page.getByTestId('session-run')).toHaveAttribute('data-block', 'test');
  // The test block offers no hint and does not say what the position is about.
  const missed = page.getByTestId('puzzle');
  await expect(missed).toHaveAttribute('data-phase', 'solving');
  await expect(missed.locator('.say')).toHaveText(/^(White|Black) to move$/);
  await expect(page.getByTestId('about')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Show which piece' })).toHaveCount(0);
  const start = await missed.locator('.board').getAttribute('data-fen');
  await failPuzzle(page);
  // The wrong move is followed up unasked: the built-in engine's reply is played on the board
  // as evidence, from the wrong move on, and can be stepped back and on.
  await expect(page.getByTestId('engine-reply')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('engine-reply')).toHaveAttribute('data-line', /\S+/);
  // With it the engine's number for the wrong move, and for the best one without naming it (ADR-054).
  await expect(page.getByTestId('wrong-eval')).toHaveText(/^(([+−]\d+\.\d+|0\.00) for you|Mate against you|Mate for you)(; the best move gives ([+−]\d+\.\d+|0\.00|mate))?\.$/);
  // One reply and no more (ADR-065): what follows it is stepped by hand.
  await expect(page.getByTestId('line-steps')).toHaveAttribute('data-step', '2');
  await expect(page.getByTestId('line-steps')).toHaveAttribute('data-playing', 'false');
  await page.waitForTimeout(1200);
  await expect(page.getByTestId('line-steps')).toHaveAttribute('data-step', '2');
  const asked = await missed.locator('.board').getAttribute('data-fen');
  await page.getByTestId('line-prev').click();
  await expect(missed.locator('.board')).not.toHaveAttribute('data-fen', asked!);
  // The solution shows its first move and is stepped through, and then the position can be played by hand:
  // that second go is practice and changes nothing that was recorded.
  await page.getByRole('button', { name: 'Show the answer' }).click();
  await expect(page.getByTestId('verdict-revealed')).toBeVisible();
  // The wrong move and the solution side by side, each with the engine's number; the solution's is the higher.
  const number = async (id: string) => Number(await page.getByTestId(id).locator('.line-bar').getAttribute('data-score'));
  await expect(page.getByTestId('line-best').getByTestId('line-eval')).toHaveText(/^([+−]\d+\.\d+|0\.00|[+−]M)$/, { timeout: 30_000 });
  await expect(page.getByTestId('line-you').getByTestId('line-eval')).toHaveText(/^([+−]\d+\.\d+|0\.00|[+−]M)$/);
  expect(await number('line-you')).toBeLessThan(await number('line-best'));
  await expect(page.getByTestId('about')).toContainText(/rated \d+/);
  const solution = page.getByTestId('line-steps');
  await expect(solution).toHaveAttribute('data-line', 'best');
  await expect(solution).toHaveAttribute('data-step', '1');
  await expect(solution).toHaveAttribute('data-playing', 'false');
  for (let i = 1; i < Number(await solution.getAttribute('data-length')); i++) await page.getByTestId('line-next').click();
  await expect(solution).toHaveAttribute('data-step', (await solution.getAttribute('data-length'))!);
  await expect(page.getByTestId('line-next')).toBeDisabled();
  // The wrong move stands beside the solution as a chip of its own, to be compared.
  await expect(page.getByTestId('line-you')).toBeVisible();
  await expect(page.getByTestId('line-best')).toContainText('Solution');
  await expect(missed.locator('.board')).not.toHaveAttribute('data-fen', start!);
  // A solution that was shown is played by hand before the run goes on (ADR-058): the main
  // button is "Play it yourself" and there is no "Next". Looking at the solution a second
  // time during that go does not buy a way round it either.
  await expect(page.getByTestId('next')).toHaveCount(0);
  await expect(page.getByTestId('replay')).toHaveText('Play it yourself');
  await page.getByTestId('replay').click();
  await expect(missed.locator('.board')).toHaveAttribute('data-fen', start!);
  await expect(page.getByTestId('next')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show the answer' }).click();
  await expect(page.getByTestId('verdict-revealed')).toBeVisible();
  await expect(page.getByTestId('next')).toHaveCount(0);
  await page.getByTestId('replay').click();
  await expect(missed.locator('.board')).toHaveAttribute('data-fen', start!);
  await solvePuzzle(page);
  await expect(page.getByTestId('next')).toBeVisible();
  await expect(page.getByTestId('verdict-solved')).toContainText('Solved on the second go.');
  await expect(missed).toHaveAttribute('data-outcome', 'fail');

  // Ending the day asks once.
  await page.getByTestId('end-block').click();
  await page.getByTestId('end-confirm-no').click();
  await expect(page.getByTestId('session-run')).toHaveAttribute('data-block', 'test');
  await page.getByTestId('end-block').click();
  await page.getByTestId('end-confirm-yes').click();

  // Summary derives from the recorded attempts; the concept is studied, not yet demonstrated.
  await expect(page.getByTestId('summary')).toBeVisible();
  await expect(page.getByTestId('summary-unseen')).toHaveText('1 of 2 solved first try');
  await expect(page.getByTestId('summary')).toContainText('Done for today');
  await expect(page.getByTestId('done-rows')).toContainText('Hanging pieces read');

  // The learner may still take the check at any time from the concept's own page
  // (5 unseen, no hints, not skippable, and it does not name its theme while running).
  await page.goto('./#/learn/safety.hanging-pieces');
  await page.getByTestId('start-check').click();
  await expect(page.getByTestId('run-note')).toHaveText('Test 1 of 5');
  await expect(page.getByTestId('skip')).toHaveCount(0);
  for (let i = 0; i < 5; i++) {
    await solvePuzzle(page);
    await page.getByTestId('next').click();
  }
  await expect(page.getByTestId('check-result')).toHaveAttribute('data-passed', 'true');
  await page.getByTestId('check-done').click();
  await page.getByTestId('tab-progress').click();
  await page.getByTestId('all-stats').click();
  await expect(page.getByTestId('card-unseen')).toContainText('6 of 7');
  await expect(page.getByTestId('card-unseen')).toContainText('Provisional');
  await expect(page.getByTestId('card-coverage')).toContainText('1 of 29');
  // The per-concept table is behind the card, with the positions.
  await page.getByTestId('card-unseen').click();
  await expect(page.getByTestId('detail-puzzles')).toBeVisible();
  // 1 apply + 5 check positions carry the hanging-piece tag; the mixed-test position may carry it too.
  expect(Number(await page.getByTestId('row-safety.hanging-pieces').getAttribute('data-n'))).toBeGreaterThanOrEqual(6);
  // Concepts with no observations say "untested", never 0%.
  expect(await page.locator('[data-testid^="row-"][data-n="0"]').count()).toBeGreaterThanOrEqual(5);
  await expect(page.locator('[data-testid^="row-"][data-n="0"]').first()).toContainText('untested');

  // Drill-down shows exactly the attempts behind the number, and each opens its position.
  await page.getByTestId('view-unseen').click();
  await expect(page.getByTestId('attempt-row')).toHaveCount(7);
  await page.locator('[data-testid=attempt-row][data-outcome=fail]').click();
  await expect(page.getByTestId('position-view')).toContainText('missed, first time seen');

  // Restart: everything is still there.
  await page.reload();
  await page.getByTestId('tab-today').click();
  await expect(page.getByTestId('summary')).toBeVisible();
  await page.getByTestId('tab-learn').click();
  await expect(page.getByTestId('concept-safety.hanging-pieces')).toHaveAttribute('data-stage', 'demonstrated');
  // Practice has no tab of its own since ADR-069: it is reached from Course.
  await page.getByTestId('tab-learn').click();
  await page.getByTestId('course-more').click();
  await expect(page.getByTestId('practice-review')).toContainText('1 in the queue');
});

test('local lesson: read the public-domain text, play its moves, and it is recorded as studied', async ({ page }) => {
  await openApp(page, '#/learn/tactics.double-attack');
  await expect(page.getByTestId('concept-stage')).toHaveText('Not started');
  // The book's chapter, beside the topic's lesson in today's words (ADR-083).
  const lasker = page.getByTestId('start-lesson').filter({ hasText: 'How the different men cooperate' });
  await lasker.click();
  const lesson = page.getByTestId('lesson');
  await expect(lesson).toContainText('Edward Lasker');
  await expect(lesson).toContainText('There are two kinds of elementary attack.');

  const steps = Number(await lesson.getAttribute('data-steps'));
  for (let s = 1; s <= steps; s++) {
    await expect(lesson).toHaveAttribute('data-step', String(s));
    const tryBox = page.getByTestId('lesson-try');
    if (await tryBox.count()) {
      const finished = async () => (await tryBox.getAttribute('data-finished')) === 'true';
      for (let i = 0; i < 6; i++) {
        if (await finished()) break;
        const expected = (await tryBox.getAttribute('data-expected'))!;
        await playUntilAccepted(page, tryBox, expected, finished);
      }
      await expect(tryBox).toHaveAttribute('data-finished', 'true');
    }
    await page.getByTestId('lesson-next').click();
  }
  await expect(page.getByTestId('concept-stage')).toHaveText('Studied · test due');
  await expect(page.getByTestId('start-check')).toHaveText('Take the test');

  // A lesson can be left and resumed part-way.
  await lasker.click();
  await page.getByTestId('lesson-next').click();
  await expect(page.getByTestId('lesson')).toHaveAttribute('data-step', '2');
  await page.reload();
  await lasker.click();
  await expect(page.getByTestId('lesson')).toHaveAttribute('data-step', '2');
});

test('a hint makes the attempt assisted and keeps it out of first-try successes', async ({ page }) => {
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  await page.getByRole('button', { name: 'Show which piece' }).click();
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-outcome', 'assisted');
  await solvePuzzle(page);
  await expect(page.getByTestId('verdict-solved')).toContainText('Solved with a hint.');
  await page.goto('./#/progress/all');
  await expect(page.getByTestId('card-unseen')).toContainText('0 of 1');
});

test('fits an iPhone-size screen: board fully visible and tabs reachable', async ({ page }) => {
  await openApp(page, '#/practice/run?concept=tactics.double-attack');
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  const viewport = page.viewportSize()!;
  const board = (await page.locator('.board').boundingBox())!;
  expect(board.x).toBeGreaterThanOrEqual(0);
  expect(board.x + board.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(board.y + board.height).toBeLessThanOrEqual(viewport.height);
  expect(board.width).toBeGreaterThanOrEqual(Math.min(viewport.width, 320) - 40);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // Tabs are hidden while a position is on screen and return on every home screen.
  await expect(page.getByTestId('tab-today')).toBeHidden();
  await page.getByRole('link', { name: 'Practice' }).click();
  await expect(page.getByTestId('tab-today')).toBeVisible();
  for (const t of ['today', 'learn', 'progress']) {
    const box = (await page.getByTestId(`tab-${t}`).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
});

test('a tap lands on the right square after something appears above the board without a scroll', async ({ page }) => {
  await openApp(page, '#/practice/run?concept=mate.in-one');
  const puzzle = page.getByTestId('puzzle');
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  const board = page.locator('.board').first();
  await expect(board).not.toHaveAttribute('data-movable', 'none');
  const expected = (await puzzle.getAttribute('data-expected'))!;
  // Touch the board once so the board library has measured where it is ...
  await board.click({ position: { x: 2, y: 2 } });
  // ... then push it down the way a notice appearing above it does: no scroll, no resize.
  await page.evaluate(() => {
    const note = document.createElement('p');
    note.textContent = 'This block’s minutes are used.';
    note.style.cssText = 'height:73px;margin:0';
    const main = document.querySelector('main')!;
    main.insertBefore(note, main.firstChild);
  });
  const box = (await board.boundingBox())!;
  const orientation = (await board.getAttribute('data-orientation'))!;
  const at = (square: string) => {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]) - 1;
    const col = orientation === 'white' ? file : 7 - file;
    const row = orientation === 'white' ? 7 - rank : rank;
    return { x: box.x + ((col + 0.5) * box.width) / 8, y: box.y + ((row + 0.5) * box.height) / 8 };
  };
  // Raw taps at the squares' real screen positions (the usual helper scrolls first, which would hide the fault).
  for (const sq of [expected.slice(0, 2), expected.slice(2, 4)]) {
    const p = at(sq);
    await page.mouse.click(p.x, p.y);
  }
  await expect(page.getByTestId('verdict-wrong')).toHaveCount(0);
  await expect(puzzle).toHaveAttribute('data-phase', 'solved');
  await expect(puzzle).toHaveAttribute('data-outcome', 'success');
});

test('the test for a studied concept leads a later day’s session, named and begun by the person; passing it demonstrates the concept; the day can be ended between parts and says what is left (ADR-070)', async ({ page, context }) => {
  await page.clock.install({ time: new Date(2026, 10, 10, 9, 0, 0) });
  await openApp(page, '#/learn/safety.hanging-pieces');
  const popup = context.waitForEvent('page');
  await openMoreLessons(page);
  await page.getByTestId('open-link').first().click();
  await (await popup).close();
  await page.getByTestId('mark-done').click();
  await expect(page.getByTestId('concept-stage')).toHaveText('Marked done by you · test due');

  // Next morning: the test leads the day, before the new lesson (ADR-070; it was the last part, and
  // was reached on fewer than half of the owner's days). Today says so, and names it.
  await page.clock.setSystemTime(new Date(2026, 10, 11, 9, 0, 0));
  await page.goto('./#/today');
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('today-length')).toHaveText('15 min');
  await expect(page.getByTestId('today-line')).toHaveText('First the test on “Hanging pieces”.');
  await expect(page.getByRole('list', { name: 'Session order' }).getByRole('listitem')).toHaveText(['Test', 'Lesson', 'Practice']);
  const lesson = (await page.getByTestId('today-card').locator('h2').textContent())!;
  expect(lesson).not.toBe('Hanging pieces');
  await page.getByTestId('start-session').click();
  await expect(page.getByTestId('session-run')).toHaveAttribute('data-block', 'test');
  // The test says what it is on and waits to be begun (ADR-067); its positions still do not name the topic.
  const intro = page.getByTestId('test-intro');
  await expect(intro).toContainText('Hanging pieces');
  await expect(intro).toContainText('5 positions you have not seen, no hints. 4 right passes.');
  await expect(page.getByTestId('test-intro-when')).toContainText('You marked the lesson done on');
  await expect(page.getByTestId('puzzle')).toHaveCount(0);
  await page.getByTestId('test-start').click();
  await expect(page.getByTestId('run-note')).toHaveText('Test 1 of 5');
  await expect(page.getByTestId('time-up')).toHaveCount(0);
  await expect(page.getByTestId('puzzle')).not.toContainText('Hanging pieces');
  for (let i = 0; i < 5; i++) {
    await solvePuzzle(page);
    await page.getByTestId('next').click();
  }
  await expect(page.getByTestId('check-result')).toHaveAttribute('data-passed', 'true');
  await expect(page.getByTestId('check-result')).toContainText('Hanging pieces');
  await page.getByTestId('check-done').click();

  // The part's minutes are not used up yet: mixed positions follow until they are. Then the run
  // stops on a card: what was done, what is next, and a way to end the day there.
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  await page.clock.runFor(3 * 60_000);
  await solvePuzzle(page);
  await page.getByTestId('next').click();
  const between = page.getByTestId('between');
  await expect(between).toHaveAttribute('data-from', 'test');
  await expect(between).toHaveAttribute('data-next', 'learn');
  await expect(between).toContainText('Test passed');
  await expect(page.getByTestId('between-what')).toHaveText('Hanging pieces');
  await expect(between).toContainText('1of 29 topics learned');
  await expect(between.locator('.hero h2')).toHaveText(`Lesson: ${lesson}`);
  await expect(page.getByTestId('enough-line')).toHaveText('The day counts already.');
  await expect(page.getByTestId('puzzle')).toHaveCount(0); // nothing is asked behind the card
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // Left there and opened again: the parts show what is done, with "Continue" and the time left.
  await page.goto('./#/today');
  await expect(page.getByTestId('today')).toHaveAttribute('data-state', 'active');
  await expect(page.getByTestId('today-line')).toHaveCount(0);
  await expect(page.getByTestId('today-left')).toHaveText('13 min left');
  await expect(page.locator('.session-steps .is-done')).toHaveText(['Test completed']);
  await expect(page.locator('.session-steps [aria-current="step"]')).toHaveText('Lesson');
  await expect(page.getByTestId('today-counts')).toHaveAttribute('data-counts', 'true');
  await expect(page.getByTestId('today-counts')).toContainText('Today counts 6 positions so far');
  // Once the day counts it can be shared from here (ADR-105).
  await expect(page.getByTestId('today-counts').getByTestId('share-day')).toHaveText('Share today');
  await expect(page.getByTestId('streak')).toHaveAttribute('data-current', '1');
  await expect(page.getByTestId('resume-session')).toHaveText('Continue');
  await page.getByTestId('resume-session').click();
  // Coming back does not show the card again: the lesson is on the screen.
  await expect(page.getByTestId('session-run')).toHaveAttribute('data-block', 'learn');
  await expect(page.getByTestId('between')).toHaveCount(0);

  // "Enough for today": the day is closed as it stands, and says what comes first next time.
  await page.goto('./#/today');
  await page.getByTestId('enough-today').click();
  const done = page.getByTestId('summary');
  await expect(done).toContainText('Done for today');
  await expect(page.getByTestId('summary-time')).toContainText('6 positions');
  await expect(page.getByTestId('done-streak')).toHaveText('1day in a row');
  await expect(page.getByTestId('done-course')).toHaveText('+1topic, now 1');
  await expect(page.getByTestId('done-rows')).toContainText('Hanging pieces learned: test passed');
  await expect(page.getByTestId('done-left').locator('p')).toHaveText(`${lesson} lesson not read`);
  await expect(page.getByTestId('scoresheet')).toHaveCount(0);
  // The next day plans the lesson that was left.
  await page.clock.setSystemTime(new Date(2026, 10, 12, 9, 0, 0));
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('today-card').locator('h2')).toHaveText(lesson);
  await expect(page.getByTestId('today-line')).toHaveCount(0);
  await page.goto('./#/learn');
  await expect(page.getByTestId('concept-safety.hanging-pieces')).toHaveAttribute('data-stage', 'demonstrated');
});

test('a lesson example does not fault a sound move that is not the text’s: no miss is recorded and the text’s move is still asked', async ({ page }) => {
  await openApp(page, '#/learn/mate.in-two');
  await page.getByTestId('start-lesson').click();
  const example = page.getByTestId('lesson-try');
  // Walk to the first asked move that has a recorded sound alternative, playing the text's moves until then.
  const evidence = JSON.parse(readFileSync('content/verification/lessons.json', 'utf8')) as { lessons: { lesson: string; tries: { fen: string; move: string; alternatives: { uci: string; san: string }[] }[] }[] };
  const tries = evidence.lessons.find((l) => l.lesson === 'lasker-mate-in-two')!.tries;
  const target = tries.find((t) => t.alternatives.length > 0)!;
  const board = (fen: string) => fen.split(' ').slice(0, 2).join(' ');
  for (let guard = 0; guard < 30; guard++) {
    if (await example.count()) {
      const fen = (await example.locator('.board').getAttribute('data-fen'))!;
      if ((await example.getAttribute('data-finished')) === 'false' && board(fen) === board(target.fen)) break;
      if ((await example.getAttribute('data-finished')) === 'false') {
        const expected = (await example.getAttribute('data-expected'))!;
        await playUntilAccepted(page, example, expected, async () => (await example.getAttribute('data-finished')) === 'true');
        continue;
      }
    }
    // Move on one step and wait until the next step is really on screen before looking again.
    const part = await page.getByTestId('lesson').getAttribute('data-step');
    await page.getByTestId('lesson-next').click();
    await expect(page.getByTestId('lesson')).not.toHaveAttribute('data-step', part!);
  }
  const alt = target.alternatives[0]!;
  await playMove(page, alt.uci);
  const other = page.getByTestId('lesson-other');
  await expect(other).toContainText(`${alt.san} is sound, but not the text’s move.`);
  await expect(other).not.toContainText('miss');
  await expect(example.locator('.verdict.wrong')).toHaveCount(0);
  // A move that throws the position away is still told apart (checked by the engine on the device).
  await playMove(page, 'h6f8');
  await expect(example.locator('.verdict.wrong')).toContainText('is not the move the text plays', { timeout: 30_000 });
  await expect(other).toHaveCount(0);
  // The example is not over: the text's move is still wanted, and playing it finishes the step.
  await expect(example).toHaveAttribute('data-finished', 'false');
  await expect(example).toHaveAttribute('data-expected', target.move);
  await playUntilAccepted(page, example, target.move, async () => (await example.getAttribute('data-expected')) !== target.move);
  await expect(other).toHaveCount(0);
});

test('a check interrupted by a reload goes on with the answers already given', async ({ page }) => {
  await openApp(page, '#/learn/mate.in-one');
  await page.getByTestId('start-check').click();
  // Two positions missed before the interruption.
  for (let i = 0; i < 2; i++) {
    await failPuzzle(page);
    await page.getByRole('button', { name: 'Show the answer' }).click();
    // In a check too the shown solution is played by hand; that go is not recorded, so the miss stands.
    await expect(page.getByTestId('next')).toHaveCount(0);
    await page.getByTestId('replay').click();
    await solvePuzzle(page);
    await page.getByTestId('next').click();
  }
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  await page.reload(); // what iOS does to an app that sat in the background
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  await page.getByTestId('start-check').click();
  await expect(page.getByTestId('run-note')).toHaveText('Test 3 of 5');
  for (let i = 0; i < 3; i++) {
    await solvePuzzle(page);
    await page.getByTestId('next').click();
  }
  // Three more, not five fresh ones: the two misses still count.
  const result = page.getByTestId('check-result');
  await expect(result).toHaveAttribute('data-passed', 'false');
  await expect(result).toContainText('3 of 5 solved first try');
});

test('a double tap on "Next position" does not act on the position that follows', async ({ page }) => {
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await solvePuzzle(page);
  const puzzle = page.getByTestId('puzzle');
  const first = await puzzle.getAttribute('data-puzzle-id');
  const next = page.getByTestId('next');
  await expect(next).toBeEnabled();
  const box = (await next.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  // Two taps on the same spot, 150 ms apart, then a third for good measure.
  await page.mouse.click(x, y);
  await page.waitForTimeout(150);
  await page.mouse.click(x, y);
  await page.waitForTimeout(120);
  await page.mouse.click(x, y);
  await expect(puzzle).not.toHaveAttribute('data-puzzle-id', first!);
  const second = await puzzle.getAttribute('data-puzzle-id');
  await page.waitForTimeout(900);
  // Still the second position, untouched: no hint taken, nothing skipped or revealed.
  await expect(puzzle).toHaveAttribute('data-puzzle-id', second!);
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  await expect(puzzle).toHaveAttribute('data-outcome', '');
});


test('a lesson says when it asks: reading pages show a captioned figure, questions say Your turn and fit the screen', async ({ page }, info) => {
  await openApp(page, '#/learn/safety.hanging-pieces');
  // The book's chapter is the topic's second lesson since ADR-080.
  await page.getByTestId('start-lesson').nth(1).click();
  const lesson = page.getByTestId('lesson');
  await expect(lesson).toHaveAttribute('data-page', 'read');
  await expect(page.getByTestId('lesson-figure').first()).toContainText('Diagram 5');
  await expect(lesson).not.toContainText('to move');
  await expect(page.getByTestId('your-turn')).toHaveCount(0);
  // The book's long lead-in to the first question is a page to read, with its diagram.
  await page.getByTestId('lesson-next').click();
  await expect(lesson).toHaveAttribute('data-page', 'read');
  await expect(page.getByTestId('lesson-figure')).toHaveCount(1);
  await page.getByTestId('lesson-next').click();
  await expect(lesson).toHaveAttribute('data-page', 'ask');
  await expect(page.getByTestId('your-turn')).toContainText('Your turn');
  await expect(page.getByTestId('lesson-figure')).toHaveCount(0);
  await expect(page.getByTestId('lesson-try')).toContainText('to move. Find the book’s move.');
  if (info.project.name === 'iphone-webkit') {
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
  }
});

/** "More lessons" (links to other sites) is folded on a concept that has a lesson of its own (ADR-064). */
async function openMoreLessons(page: import('@playwright/test').Page) {
  const more = page.getByTestId('more-lessons');
  if ((await more.getAttribute('open')) === null) await more.locator('summary').click();
}
