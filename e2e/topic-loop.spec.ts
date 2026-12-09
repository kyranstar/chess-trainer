import { expect, test } from '@playwright/test';
import { openApp, playMove } from './helpers';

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
