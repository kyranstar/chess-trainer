import { describe, expect, it } from 'vitest';
import type { Attempt } from '../db/types';
import { LADDER, ladderAim, ladderOffset, levelAim } from './ladder';

const NOW = Date.UTC(2026, 10, 30, 12);
const MIN = 60_000;
let n = 0;
const answer = (minutesAgo: number, outcome: Attempt['outcome'], over: Partial<Attempt> = {}): Attempt => ({
  uuid: `a${n++}`, deviceId: 'd', sessionId: null, context: 'practice', exerciseId: `lichess:${n}`, exerciseKind: 'puzzle', contentVersion: 'v', conceptId: null, themes: [],
  rating: 1400, ts: NOW - minutesAgo * MIN, elapsedMs: 1000, firstMove: null, played: [], mistakes: 0, hints: 0, outcome, acceptedAlternative: false,
  fresh: true, scheduledReview: false, daysSinceLast: null, schedulerVersion: 'x', tzOffsetMin: 0, ...over,
} as Attempt);

describe('the ladder inside a sitting (ADR-065)', () => {
  it('starts a little under the level', () => {
    expect(ladderOffset([], NOW)).toBe(LADDER.START);
    expect(ladderAim(1600, [], NOW)).toEqual({ target: 1450, window: 60, floor: 1300 });
  });

  it('goes up with each puzzle solved first try and down, by more, with each miss', () => {
    expect(ladderOffset([answer(3, 'success')], NOW)).toBe(-100);
    expect(ladderOffset([answer(6, 'success'), answer(3, 'success')], NOW)).toBe(-50);
    expect(ladderOffset([answer(9, 'success'), answer(6, 'success'), answer(3, 'fail')], NOW)).toBe(-150);
    // Whatever order the rows come in.
    expect(ladderOffset([answer(3, 'fail'), answer(9, 'success'), answer(6, 'success')], NOW)).toBe(-150);
  });

  it('stays within its limits', () => {
    expect(ladderOffset(Array.from({ length: 12 }, (_, i) => answer(30 - i, 'success')), NOW)).toBe(LADDER.HI);
    expect(ladderOffset(Array.from({ length: 6 }, (_, i) => answer(30 - i, 'fail')), NOW)).toBe(LADDER.LO);
  });

  it('a sitting ends with three quarters of an hour without a puzzle: the next one starts again', () => {
    const morning = [answer(300, 'success'), answer(297, 'success'), answer(294, 'success')];
    expect(ladderOffset(morning, NOW)).toBe(LADDER.START);
    expect(ladderOffset([...morning, answer(2, 'success')], NOW)).toBe(-100);
    // Twenty minutes between two answers is one sitting.
    expect(ladderOffset([answer(40, 'success'), answer(20, 'success'), answer(1, 'success')], NOW)).toBe(0);
  });

  it('is moved only by new puzzles answered in practice: not by a check, the test block, a review, a hint or a skip', () => {
    const rows = [
      answer(9, 'success', { context: 'check' }), answer(8, 'success', { context: 'test' }), answer(7, 'success', { fresh: false }),
      answer(6, 'assisted'), answer(5, 'skipped'), answer(4, 'success', { exerciseKind: 'own-move' }), answer(3, 'success', { context: 'apply' }),
    ];
    expect(ladderOffset(rows, NOW)).toBe(-100);
  });

  it('the test block aims at the level itself, with the same floor', () => {
    expect(levelAim(1600)).toEqual({ target: 1600, window: 150, floor: 1300 });
  });
});
