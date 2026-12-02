import { expect, type Page, test } from '@playwright/test';
import { openApp, playMove } from './helpers';

function attemptsOnDevice(page: Page): Promise<number> {
  return page.evaluate(() => new Promise<number>((resolve, reject) => {
    const open = indexedDB.open('chess-trainer');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const count = open.result.transaction('attempts').objectStore('attempts').count();
      count.onsuccess = () => resolve(count.result);
      count.onerror = () => reject(count.error);
    };
  }));
}

test('the first positions to solve: the task is said, another move is answered on the board, and the lesson ends on what was solved without help (ADR-080)', async ({ page }) => {
  await openApp(page);
  await expect(page.getByTestId('block-learn')).toContainText('Hanging pieces');
  await page.getByTestId('start-session').click();
  await expect(page.getByTestId('session-run')).toHaveAttribute('data-block', 'learn');
  const lesson = page.getByTestId('hand-lesson');
  const board = lesson.locator('.board');
  // It opens on a board, not on a page of a book, and says whose words and whose positions these are.
  await expect(lesson).toContainText('Capture an unprotected piece');
  await expect(page.getByTestId('lesson')).toHaveCount(0);
  await expect(page.getByTestId('lesson-source')).toHaveText('Positions from Lichess puzzles');
  await page.getByTestId('lesson-provenance').locator('summary').click();
  await expect(page.getByTestId('lesson-provenance')).toContainText('written for this app, not taken from a book');
  await expect(lesson).toHaveAttribute('data-steps', '6');
  await expect(lesson).toContainText('The black bishop on b6 is unprotected: if it is taken, no black piece can take back.');
  await expect(page.getByTestId('hand-task')).toHaveText('Take the bishop with the knight.');
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // A move that takes nothing is answered with that fact, and the position comes back on "Try again".
  await playMove(lesson, 'f1e2');
  await expect(page.getByTestId('hand-miss')).toHaveText('That move takes nothing. One black piece is unprotected.');
  await expect(page.getByTestId('hand-show')).toHaveCount(0);
  await page.getByTestId('hand-again').click();
  await expect(lesson).toHaveAttribute('data-miss', 'false');
  await expect(board).toHaveAttribute('data-fen', '8/3N4/1b1k3p/8/pp6/5P2/P5P1/5K2 w - - 2 62');
  await playMove(lesson, 'd7b6');
  await expect(page.getByTestId('hand-done')).toHaveText('No black piece can take back on b6. White has won a bishop.');
  await page.getByTestId('lesson-next').click();

  // Three solved at the first try: the piece named, then only "one piece is unprotected", for either side.
  for (const [step, said, task, won] of [
    ['2', 'Capture the unprotected bishop.', 'White to move.', 'No black piece can take back on d4. White has won a bishop.'],
    ['3', 'One white piece is unprotected. Capture it.', 'Black to move.', 'No white piece can take back on e5. Black has won a bishop.'],
    ['4', 'One black piece is unprotected. Capture it.', 'White to move.', 'No black piece can take back on d8. White has won a bishop.'],
  ] as const) {
    await expect(lesson).toHaveAttribute('data-step', step);
    await expect(lesson).toContainText(said);
    await expect(page.getByTestId('hand-task')).toHaveText(task);
    await playMove(lesson, (await lesson.getAttribute('data-answer'))!);
    await expect(page.getByTestId('hand-done')).toHaveText(won);
    await page.getByTestId('lesson-next').click();
  }

  // Two captures: the one that is taken back is played out on the board, with the piece that takes back.
  await expect(lesson).toHaveAttribute('data-step', '5');
  await expect(lesson).toContainText('Two white pieces can be captured. One of them is unprotected.');
  await playMove(lesson, 'a2a1');
  await expect(page.getByTestId('hand-miss')).toHaveText('The bishop takes back. A rook for a rook: nothing is won. Another white piece is unprotected.');
  await expect(board).toHaveAttribute('data-fen', /^2b2rk1\/1p2n1pp\/5p2\/4p3\/2P1P3\/3B4\/2P3PP\/B4RK1 b/);
  await expect(board).toHaveAttribute('data-movable', 'none');
  await page.getByTestId('hand-again').click();
  await expect(board).toHaveAttribute('data-fen', '2b2rk1/1p2n1pp/5p2/4p3/2P1P3/3B4/rBP3PP/R4RK1 b - - 1 19');
  await playMove(lesson, 'a2b2');
  await expect(page.getByTestId('hand-done')).toHaveText('No white piece can take back on b2. Black has won a bishop.');
  await page.getByTestId('lesson-next').click();

  // Left and come back to: the same position, and what needed help is remembered.
  await expect(lesson).toHaveAttribute('data-step', '6');
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  await expect(lesson).toHaveAttribute('data-step', '6');
  await expect(lesson).toContainText('Find a move that wins material.');
  // "Show me" makes the move, and the position counts as solved with help.
  await page.getByTestId('hand-show').click();
  await expect(page.getByTestId('hand-done')).toHaveText('No black piece can take back on e4. White has won a knight.');
  await page.getByTestId('lesson-next').click();

  // The end says what was done, in positions, and nothing about a level.
  const summary = page.getByTestId('hand-summary');
  await expect(summary).toHaveAttribute('data-alone', '3');
  await expect(summary).toHaveAttribute('data-helped', '3');
  await expect(summary).toContainText('3 solved without help');
  await expect(summary).toContainText('3 solved with help');
  await page.getByTestId('lesson-next').click();
  await expect(page.getByTestId('learn-complete')).toContainText('Lesson studied. Its test comes on a later day.');
  // Positions inside a lesson are not answers that are scored.
  expect(await attemptsOnDevice(page)).toBe(0);

  // The book's chapter on the same idea stays, as the topic's second lesson.
  await page.goto('./#/learn/safety.hanging-pieces');
  await expect(page.getByTestId('start-lesson')).toHaveCount(2);
  await expect(page.getByTestId('concept')).toHaveAttribute('data-stage', 'taught');
});
