import { describe, expect, it } from 'vitest';
import { LESSON_LEAD, practiceTurn } from './practiceTurns';

const owns = (n: number, lesson: boolean, outAt: number | null = null) => Array.from({ length: n }, (_, i) => practiceTurn(i, lesson, outAt).own);

describe('the order of the practice after a lesson (ADR-084)', () => {
  it('opens with the lesson, then takes turns with his games', () => {
    expect(LESSON_LEAD).toBe(3);
    expect(owns(9, true)).toEqual([false, false, false, true, false, true, false, true, false]);
  });

  it('counts the turns from his games in order, so their own rotation is kept', () => {
    expect([3, 5, 7, 9].map((i) => practiceTurn(i, true).ownBefore)).toEqual([0, 1, 2, 3]);
    expect(practiceTurn(4, true).ownBefore).toBe(1);
  });

  it('with no lesson every turn is from his games', () => {
    expect(owns(4, false)).toEqual([true, true, true, true]);
    expect(practiceTurn(4, false).ownBefore).toBe(4);
  });

  it('goes on with his games once the lesson has no positions left', () => {
    expect(owns(6, true, 2)).toEqual([false, false, true, true, true, true]);
    expect(practiceTurn(5, true, 2).ownBefore).toBe(3);
  });
});
