/**
 * ADR-069: the home screen shows how a person is doing (the run of days and this week, the
 * puzzle level, the course) around one filled block with the one thing to do, and a finished
 * day says "Done for today" with what it changed.
 */
import { expect, type Page, test } from '@playwright/test';
import { openApp, seedLessonEvents, solvePuzzle, storedAttempts } from './helpers';

async function endParts(page: Page, parts: string[]) {
  const run = page.getByTestId('session-run');
  for (const part of parts) {
    await expect(run).toHaveAttribute('data-block', part);
    await expect(async () => {
      await page.getByTestId('end-block').click({ timeout: 2_000 });
      await expect(run).not.toHaveAttribute('data-block', part, { timeout: 5_000 });
    }).toPass({ timeout: 20_000 });
  }
}

test('a first day, a finished day and the day after: the run of days, the level and the course on the home screen', async ({ page }) => {
  // A Wednesday.
  await page.clock.install({ time: new Date(2026, 11, 2, 18, 0, 0) });
  await openApp(page, '#/today');
  // Nothing done yet: no run, today ringed, the starting level, no topics learned.
  await expect(page.getByTestId('streak')).toHaveAttribute('data-current', '0');
  await expect(page.getByTestId('streak')).toHaveText(/This week/);
  await expect(page.locator('.streak-chip')).toHaveCount(0);
  await expect(page.getByTestId('week')).toHaveAttribute('data-done', '0');
  await expect(page.locator('.week-day.is-today')).toHaveText('W');
  await expect(page.getByTestId('tile-level')).toContainText('800');
  await expect(page.getByTestId('tile-level')).toContainText('your starting level');
  await expect(page.getByTestId('tile-course')).toContainText('0 / 29');
  await expect(page.getByTestId('world-head')).toHaveCount(0);
  await expect(page.getByTestId('tile-rating')).toHaveCount(0);
  // One filled block, with the one button in it; nothing scrolls sideways.
  await expect(page.getByTestId('today-card').getByTestId('start-session')).toBeVisible();
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // The day's training, cut short: two puzzles solved in the test part.
  await page.getByTestId('start-session').click();
  await endParts(page, ['learn', 'apply']);
  await solvePuzzle(page);
  await page.getByTestId('next').click();
  await solvePuzzle(page);
  await page.getByTestId('next').click();
  await page.getByTestId('end-block').click();
  await page.getByTestId('end-confirm-yes').click();

  // Done for today: what the day changed, this week with today ticked, and the table one tap away.
  const done = page.getByTestId('summary');
  await expect(done).toContainText('Done for today');
  await expect(page.getByTestId('summary-time')).toContainText('2 positions');
  await expect(page.getByTestId('done-streak')).toHaveText('1day in a row');
  await expect(page.getByTestId('done-level')).toContainText(/^\+\d+level, now \d+$/);
  await expect(page.getByTestId('done-course')).toHaveText('0of 29 topics');
  await expect(done.getByTestId('week')).toHaveAttribute('data-done', '1');
  await expect(page.getByTestId('summary-unseen')).toBeHidden();
  await page.getByTestId('summary-details').locator('summary').click();
  await expect(page.getByTestId('summary-unseen')).toHaveText('2 of 2 solved first try');
  // What to take from it, top to bottom: how much was right, each kind with a bar, what was all right.
  await expect(page.getByTestId('run-overall')).toHaveText('2 of 2 right');
  await expect(page.getByTestId('take-lines')).toHaveText('All right: new puzzles.');
  await expect(page.getByTestId('take-again')).toHaveCount(0);
  await expect(page.getByTestId('scoresheet')).toHaveCount(0);
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // The next morning the run is alive and says so; the level tile says what the week did.
  await page.goto('./#/learn');
  await page.clock.setSystemTime(new Date(2026, 11, 3, 8, 0, 0));
  await page.goto('./#/today');
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('streak')).toHaveAttribute('data-current', '1');
  await expect(page.getByTestId('streak')).toContainText('1 day in a row');
  await expect(page.locator('.week-day.is-done')).toHaveCount(1);
  await expect(page.locator('.week-day.is-today')).toHaveText('T');
  await expect(page.getByTestId('tile-level')).toContainText(/\+\d+ this week/);

  // Two days without training: the run is over, but this week's history remains.
  await page.clock.setSystemTime(new Date(2026, 11, 5, 8, 0, 0));
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('streak')).toHaveAttribute('data-current', '0');
  await expect(page.locator('.streak-chip')).toHaveCount(0);
  await expect(page.getByTestId('week')).toHaveAttribute('data-done', '1');
});

test('the lesson preview matches the first teaching board and records no attempt', async ({ page }) => {
  await openApp(page);
  const preview = page.getByTestId('session-diagram');
  await expect(preview.locator('cg-board')).toBeVisible();
  await expect(preview).toHaveAccessibleName(/white to move.*knight d7.*bishop b6/i);
  const fen = await preview.getAttribute('data-fen');
  const side = await preview.getAttribute('data-orientation');
  expect(await storedAttempts(page)).toHaveLength(0);
  await page.getByTestId('start-session').click();
  const board = page.getByTestId('hand-lesson').locator('.board');
  await expect(board).toHaveAttribute('data-fen', fen!);
  await expect(board).toHaveAttribute('data-orientation', side!);
});

test('a narrow phone can start immediately, choose harder practice and resume without a second setup', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openApp(page);
  await page.evaluate(() => document.fonts.ready);
  const start = page.getByTestId('start-session');
  await expect(start).toBeInViewport({ ratio: 1 });
  const box = (await start.boundingBox())!;
  expect(box.y + box.height).toBeLessThan((await page.locator('.tabs').boundingBox())!.y);
  await page.getByTestId('today-options').locator('summary').click();
  await expect(page.getByRole('radio', { name: 'Standard' })).toBeChecked();
  await page.getByRole('radio', { name: 'Harder' }).check();
  await expect(page.getByRole('radio', { name: 'Harder' })).toBeChecked();
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(320);
  await start.click();
  await expect(page.getByTestId('session-run')).toBeVisible();
  await openApp(page);
  await expect(page.getByTestId('today-options')).toHaveCount(0);
  await expect(page.getByTestId('today-card')).toContainText('Harder practice');
  await page.getByTestId('resume-session').click();
  await expect(page.getByTestId('session-run')).toHaveAttribute('data-block', 'learn');
});

test('the daily difficulty survives reopening and resets the next day', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 2, 18) });
  await openApp(page);
  const options = page.getByTestId('today-options').locator('summary');
  await options.click();
  await page.getByRole('radio', { name: 'Harder' }).check();
  await expect(options).toContainText('Harder');
  await page.reload();
  await options.click();
  await expect(page.getByRole('radio', { name: 'Harder' })).toBeChecked();
  await page.clock.setSystemTime(new Date(2026, 11, 3, 8));
  await page.reload();
  await options.click();
  await expect(page.getByRole('radio', { name: 'Standard' })).toBeChecked();
});

test('course progress follows recorded tests on both screens', async ({ page }) => {
  await openApp(page);
  const conceptId = 'safety.hanging-pieces';
  const ts = Date.now() - 2 * 86_400_000;
  await seedLessonEvents(page, [
    { conceptId, lessonId: null, type: 'local-completed', ts },
    { conceptId, lessonId: null, type: 'check-passed', ts: ts + 60_000 },
  ]);
  await expect(page.getByTestId('tile-course')).toContainText('1 / 29');
  await page.getByTestId('tile-course').click();
  await expect(page.getByTestId('learn-counts')).toHaveText('1 of 29 learned');
  await expect(page.getByTestId('concept-safety.hanging-pieces')).toHaveAttribute('data-stage', 'demonstrated');
});

test('Course is Learn and Practice in one screen, with three tabs; Progress opens on what a person follows, with every number one tap away', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 2, 18, 0, 0) });
  await openApp(page, '#/today');
  // Three tabs.
  await expect(page.locator('nav.tabs a')).toHaveText(['Today', 'Course', 'Progress']);

  // The next lesson and current topic group are immediately available.
  await page.getByTestId('tab-learn').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Course');
  await expect(page.getByTestId('world-map')).toHaveCount(0);
  await expect(page.getByTestId('learn-next')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('learn-counts')).toHaveText('0 of 29 learned');
  await expect(page.locator('.up-next')).toContainText('Hanging pieces');
  await expect(page.getByTestId('learn-next')).toHaveText('Start');
  const groups = page.getByTestId('course-group');
  await expect(groups.locator('h2')).toHaveText(['Board vision and safety', 'Checkmates', 'Tactics', 'Openings', 'Endgames', 'Strategy and calculation', 'The rules']);
  await expect(page.locator('[data-testid=course-group][open]')).toHaveCount(1);
  await expect(page.getByTestId('concept-safety.hanging-pieces')).toBeVisible();
  await expect(page.getByTestId('concept-tactics.pin')).toBeHidden();
  await groups.nth(2).locator('summary').click();
  await expect(page.getByTestId('concept-tactics.pin')).toBeVisible();
  await expect(page.getByTestId('concept-tactics.pin')).toContainText('after Hanging pieces');
  expect(await page.evaluate(() => document.scrollingElement!.scrollHeight / window.innerHeight)).toBeLessThan(2.3);
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  // Practice is reached from here, and leads back.
  await expect(page.getByTestId('course-review')).toHaveCount(0);
  await page.getByTestId('course-more').click();
  await expect(page.getByTestId('practice-mix')).toBeVisible();
  await expect(page.locator('nav.tabs a.is-on')).toHaveText('Course');
  await page.locator('a.back').click();
  await expect(page.getByTestId('learn-home')).toBeVisible();

  // Something practised: ten puzzles from the course's own practice.
  await page.goto('./#/practice/run?concept=mate.in-one');
  for (let i = 0; i < 5; i++) {
    await solvePuzzle(page);
    await page.getByTestId('next').click();
    await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  }

  // Progress: three tiles and the last four weeks; no games, so no games block; everything else behind one row.
  await page.goto('./#/progress');
  await expect(page.getByTestId('progress-overview')).toBeVisible();
  await expect(page.getByTestId('overview-streak')).toHaveText('1day in a row');
  await expect(page.getByTestId('overview-level')).toContainText('puzzle level');
  await expect(page.getByTestId('overview-course')).toHaveText('0 / 29topics learned');
  await expect(page.getByTestId('overview-weeks')).toContainText('1 of 28 days');
  await expect(page.getByTestId('games-hero')).toHaveCount(0);
  expect(await page.evaluate(() => document.scrollingElement!.scrollHeight / window.innerHeight)).toBeLessThan(1.5);
  await page.getByTestId('all-stats').click();
  await expect(page.getByTestId('progress-home')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('All statistics');
  await expect(page.getByTestId('card-unseen')).toBeVisible();
  await page.getByTestId('stats-back').click();
  await expect(page.getByTestId('progress-overview')).toBeVisible();
});

test('the Practice page is one filled block and groups that fold; All statistics is an index with a number a line (ADR-075)', async ({ page }) => {
  await openApp(page, '#/practice');
  const screen = page.viewportSize()!.height;
  // One filled block with the one button; what is due beside it; everything else folded but the first group.
  await expect(page.locator('.hero')).toHaveCount(1);
  await expect(page.locator('.hero').getByTestId('practice-mix')).toHaveText('Just practise');
  await expect(page.getByTestId('practice-review')).toContainText('0 due now');
  const groups = page.getByTestId('practice-group');
  await expect(groups).toHaveCount(4);
  expect(await groups.evaluateAll((els) => els.map((e) => `${e.getAttribute('data-group')}:${(e as HTMLDetailsElement).open}`))).toEqual(['From your own games:true', 'Tactics by topic:false', 'Openings:false', 'Endgames:false']);
  expect(await page.evaluate(() => document.scrollingElement!.scrollHeight)).toBeLessThan(1.5 * screen);
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  // A folded group opens, and its rows go where they went.
  await expect(page.getByTestId('practice-mate.in-one')).toBeHidden();
  await groups.nth(1).locator('summary').click();
  await page.getByTestId('practice-mate.in-one').click();
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  await solvePuzzle(page);

  // All statistics: the measure that now has something in it is one line with its number; its chart is on its own page.
  await page.goto('./#/progress/all');
  const card = page.getByTestId('card-unseen');
  await expect(card).toContainText('New puzzles');
  await expect(card.locator('.pcard-value')).toHaveText('100%solved');
  await expect(card.locator('.pcard-sub')).toContainText('1 of 1 new puzzles');
  await expect(card.locator('svg')).toBeHidden();
  const box = (await card.boundingBox())!;
  expect(box.height).toBeLessThan(90);
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await card.click();
  await expect(page.locator('.page svg').first()).toBeVisible();
});
