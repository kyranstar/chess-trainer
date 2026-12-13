/**
 * ADR-098: the board for someone who cannot see it or use a pointer. The board's name says whose
 * move it is, the last move and every piece; a move can be typed; each move is said once.
 */
import { expect, test } from '@playwright/test';
import { openApp } from './helpers';

test('a puzzle can be read and answered from the keyboard', async ({ page }) => {
  await openApp(page, '#/today');
  await page.goto('./#/practice/run?concept=tactics.double-attack');
  const puzzle = page.getByTestId('puzzle');
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');
  const board = puzzle.locator('.board');
  await expect(board).toHaveAttribute('aria-label', /^Chess board, (white|black) to move\.( Last move: [^.]+\.)? White: king [a-h][1-8].*\. Black: king [a-h][1-8]/);

  // A move that is not legal is said to be so, and nothing is played.
  const type = page.getByLabel('Type a move');
  await type.focus();
  await expect(page.getByTestId('board-type')).toBeVisible();
  await type.fill('Ka9');
  await type.press('Enter');
  await expect(page.getByTestId('board-said').first()).toContainText('Ka9 is not a legal move');
  await expect(puzzle).toHaveAttribute('data-phase', 'solving');

  // The solution's first move, typed as UCI, is played as if it were dragged.
  const expected = (await puzzle.getAttribute('data-expected'))!;
  const fenBefore = await board.getAttribute('data-fen');
  await type.fill(expected);
  await type.press('Enter');
  await expect(board).not.toHaveAttribute('data-fen', fenBefore!);
  await expect(page.getByTestId('board-said').first()).toContainText(/^(White|Black): (king|queen|rook|bishop|knight|pawn|castles)/);
});
