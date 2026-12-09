import { expect, test } from '@playwright/test';
import { openApp, playMove, seedLessonEvents, solvePuzzle, storedAttempts } from './helpers';

test('the fork lesson: Wikipedia’s words on two screens, then three guided forks; a reload keeps the place (ADR-083)', async ({ page }) => {
  await openApp(page, '#/learn/tactics.double-attack');
  await page.getByTestId('start-lesson').first().click();

  // Screen 1: the topic, Lichess's line, the article's diagram and words, the credit the licence asks for.
  const read = page.getByTestId('topic-read');
  await expect(read).toHaveAttribute('data-screen', '1');
  await expect(read.locator('h2')).toHaveText('Fork');
  await expect(page.getByTestId('topic-definition')).toHaveText('A move where a piece attacks two or more opposing pieces simultaneously.');
  await expect(read).toContainText("The white knight forks Black's king and rook. Black's pawn forks the white rooks.");
  await expect(read).toContainText('The attacker usually aims to capture one of the forked pieces.');
  await expect(page.getByTestId('lesson-credit')).toContainText('Wikipedia · CC BY-SA');
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId('lesson-next').click();

  // Screen 2: the game from the article, the move to find.
  const ask = page.getByTestId('lesson-try');
  await expect(page.getByTestId('your-turn')).toContainText('Tissir vs. Dreev, 2004');
  await expect(ask).toContainText('Black to move. Find the fork.');
  await playMove(ask, 'f2d3');
  await expect(ask).toContainText("In the final position the black knight forks White's queen and rook");
  await page.getByTestId('lesson-next').click();

  // Three guided forks, the targets named by the task line, the answer followed by the reply.
  const hand = page.getByTestId('hand-lesson');
  for (const n of [1, 2, 3]) {
    await expect(page.getByTestId('hand-task')).toHaveText(/^(White|Black) to move\. Find the fork\.$/);
    if (n === 2) {
      await page.reload();
      await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
      await page.getByTestId('start-lesson').first().click();
      await expect(hand).toHaveAttribute('data-step', '2');
    }
    const answer = (await hand.getAttribute('data-answer'))!;
    await playMove(hand, answer);
    await expect(hand).toHaveAttribute('data-done', 'true');
    if (n < 3) await page.getByTestId('lesson-next').click();
  }
  await expect(page.getByTestId('read-more')).toBeVisible();
  await page.getByTestId('lesson-next').click();
  await expect(page.getByTestId('concept-stage')).not.toHaveText(/Not started|Started/);
});

const DAY = 86_400_000;
const BEFORE_FORKS = ['safety.hanging-pieces', 'safety.counting', 'safety.threat-scan', 'mate.in-one', 'opening.principles'];
const learned = (ids: string[], ts: number) => ids.flatMap((conceptId) => [
  { conceptId, lessonId: null, type: 'local-completed', ts },
  { conceptId, lessonId: null, type: 'check-passed', ts: ts + 60_000 },
]);

/** Reads the fork lesson through: the two screens of the article, then the three guided forks. */
async function readForkLesson(page: import('@playwright/test').Page) {
  await expect(page.getByTestId('topic-read')).toBeVisible();
  await page.getByTestId('lesson-next').click();
  await playMove(page.getByTestId('lesson-try'), 'f2d3');
  await page.getByTestId('lesson-next').click();
  const hand = page.getByTestId('hand-lesson');
  for (const n of [1, 2, 3]) {
    await expect(hand).toHaveAttribute('data-step', String(n));
    await playMove(hand, (await hand.getAttribute('data-answer'))!);
    await expect(hand).toHaveAttribute('data-done', 'true');
    await page.getByTestId('lesson-next').click();
  }
}

test('a fork day: the lesson, then forks asked by name from easy, kept out of the level; the summary says how many (ADR-083)', async ({ page }) => {
  await openApp(page);
  await seedLessonEvents(page, learned(BEFORE_FORKS, Date.now() - 2 * DAY));
  await expect(page.getByTestId('block-learn')).toContainText('Double attack and fork');
  await page.getByTestId('start-session').click();
  await expect(page.getByTestId('session-run')).toHaveAttribute('data-block', 'learn');
  await readForkLesson(page);
  await page.getByTestId('learn-continue').click();
  const between = page.getByTestId('between-continue');
  if (await between.isVisible().catch(() => false)) await between.click();
  await expect(page.getByTestId('session-run')).toHaveAttribute('data-block', 'apply');

  // Practice: the topic by its name, from easy; never one of the lesson's own positions.
  const puzzle = page.getByTestId('puzzle');
  await expect(puzzle).toHaveAttribute('data-named', 'true');
  await expect(puzzle.locator('h2.ask')).toHaveText('Find the fork.');
  await expect(puzzle.locator('.ask-meta')).toHaveText(/^(White|Black) to move\.$/);
  expect(Number(await puzzle.getAttribute('data-rating'))).toBeLessThan(900);
  expect(['SJBMU', 'MBDx3', 'pTKKn', 'bPpQR', 'C9csw', 'YnM69']).not.toContain(await puzzle.getAttribute('data-puzzle-id'));
  await solvePuzzle(page);
  await expect.poll(async () => (await storedAttempts(page)).filter((a) => a.named && a.exerciseKind === 'puzzle' && a.outcome === 'success').length).toBe(1);
  // A guest with no games of their own: the next is a fork again, not a question from games.
  const first = await puzzle.getAttribute('data-puzzle-id');
  await page.getByTestId('next').click();
  await expect(puzzle).not.toHaveAttribute('data-puzzle-id', first!);
  await expect(puzzle).toHaveAttribute('data-named', 'true');
  await expect(page.getByTestId('own-drill')).toHaveCount(0);
  await expect(page.getByTestId('sense-drill')).toHaveCount(0);

  // The level does not move on named answers; the day's summary says what was done on the topic.
  await openApp(page);
  await page.getByTestId('enough-today').click();
  await expect(page.getByTestId('done-read')).toHaveText(/^Double attack and fork read · 1 of 1 on your own, up to \d+$/);
  await expect(page.getByTestId('done-level')).toHaveCount(0);
});

test('a test not passed brings forks back on three other positions, the reading one tap away (ADR-083 §6a)', async ({ page }) => {
  await openApp(page);
  const t = Date.now() - 3 * DAY;
  await seedLessonEvents(page, [
    ...learned(BEFORE_FORKS, t - DAY),
    { conceptId: 'tactics.double-attack', lessonId: 'wikipedia-fork', type: 'local-started', ts: t },
    { conceptId: 'tactics.double-attack', lessonId: 'wikipedia-fork', type: 'local-completed', ts: t + 1000 },
    { conceptId: 'tactics.double-attack', lessonId: null, type: 'check-failed', ts: t + DAY },
  ]);
  await expect(page.getByTestId('block-learn')).toContainText('Double attack and fork');
  await page.getByTestId('start-session').click();
  await expect(page.getByTestId('session-run')).toHaveAttribute('data-block', 'learn');
  await expect(page.getByTestId('comeback-notice')).toHaveText('Its test was not passed.');
  const hand = page.getByTestId('hand-lesson');
  await expect(hand).toHaveAttribute('data-puzzle', 'bPpQR');
  await page.getByTestId('read-again').click();
  await expect(page.getByTestId('topic-read')).toHaveAttribute('data-screen', '1');
});
