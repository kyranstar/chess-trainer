/**
 * ADR-100: the small buttons in the run bar and a lesson's way out take a tap 44 px across
 * (WCAG 2.5.5, Apple's 44 pt), whatever size they are drawn.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { openApp } from './helpers';

/** Every point 21 px left, right, above and below the centre lands on the element. */
async function takesA44pxTap(page: Page, el: Locator) {
  const b = (await el.boundingBox())!;
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const handle = await el.elementHandle();
  for (const [x, y] of [[cx - 21, cy], [cx + 21, cy], [cx, cy - 21], [cx, cy + 21]] as const) {
    const lands = await page.evaluate(([px, py, target]) => {
      const hit = document.elementFromPoint(px, py);
      return !!hit && (hit === target || target.contains(hit));
    }, [x, y, handle] as const);
    expect(lands, `${await el.getAttribute('data-testid')} at ${Math.round(x - cx)},${Math.round(y - cy)}`).toBe(true);
  }
}

test('the run bar and a lesson take a 44 px tap on their small buttons', async ({ page }) => {
  await openApp(page, '#/practice/run?concept=tactics.double-attack');
  await expect(page.getByTestId('puzzle')).toHaveAttribute('data-phase', 'solving');
  await takesA44pxTap(page, page.getByTestId('flip-board'));
  if (page.viewportSize()!.width <= 430) await takesA44pxTap(page, page.getByTestId('run-back'));
  // The board did not lose room to it.
  const board = (await page.locator('.board').boundingBox())!;
  expect(board.y + board.height).toBeLessThanOrEqual(page.viewportSize()!.height);

  await openApp(page);
  await page.getByTestId('start-session').click();
  await expect(page.getByTestId('hand-lesson')).toBeVisible();
  await takesA44pxTap(page, page.getByTestId('lesson-exit'));
});
