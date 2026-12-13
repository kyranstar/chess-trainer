// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { momentOf } from './updates';

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.classList.remove('focus-mode');
});

describe('what counts as a board on screen (ADR-096)', () => {
  it('a screen that sets focus mode', () => {
    document.documentElement.classList.add('focus-mode');
    expect(momentOf(document, 0, 0).board).toBe(true);
  });
  it('any board, even on a screen without focus mode, like a shared position or the tour', () => {
    document.body.innerHTML = '<div class="board-wrap"><div class="board"></div></div>';
    expect(momentOf(document, 0, 0).board).toBe(true);
  });
  it('no board and no focus mode', () => {
    document.body.innerHTML = '<main><h1>Today</h1></main>';
    expect(momentOf(document, 0, 0).board).toBe(false);
  });
});
