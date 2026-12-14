import { describe, expect, it } from 'vitest';
import type { Attempt } from '../db/types';
import { LADDER, ladderAim, ladderOffset, levelAim, stretchAim, warmupAim } from './ladder';

const NOW = Date.UTC(2026, 10, 30, 12);
const MIN = 60_000;
let n = 0;
const answer = (minutesAgo: number, outcome: Attempt['outcome'], over: Partial<Attempt> = {}): Attempt => ({
  uuid: `a${n++}`, deviceId: 'd', sessionId: null, context: 'practice', exerciseId: `lichess:${n}`, exerciseKind: 'puzzle', contentVersion: 'v', conceptId: null, themes: [],
  rating: 1400, ts: NOW - minutesAgo * MIN, elapsedMs: 1000, firstMove: null, played: [], mistakes: 0, hints: 0, outcome, acceptedAlternative: false,
  fresh: true, scheduledReview: false, daysSinceLast: null, schedulerVersion: 'x', tzOffsetMin: 0, ...over,
} as Attempt);

/** A level that rests on enough answers: twenty puzzles answered the day before (another sitting, in the test block). */
const known = Array.from({ length: 20 }, (_, i) => answer(24 * 60 + i, i % 3 ? 'success' : 'fail', { context: 'test' }));

describe('the ladder inside a sitting (ADR-065, ladder-v2 in ADR-067)', () => {
  it('starts under the level: a puzzle solved three times in four', () => {
    expect(ladderOffset([], NOW)).toBe(LADDER.START);
    expect(LADDER.START).toBe(-200);
    expect(ladderAim(1600, [], NOW)).toEqual({ target: 1400, window: 60, floor: 1300 });
  });

  it('goes up with each puzzle solved first try and down, by more, with each miss', () => {
    expect(ladderOffset([...known, answer(3, 'success')], NOW)).toBe(-150);
    expect(ladderOffset([...known, answer(6, 'success'), answer(3, 'success')], NOW)).toBe(-100);
    expect(ladderOffset([...known, answer(9, 'success'), answer(6, 'success'), answer(3, 'fail')], NOW)).toBe(-200);
    // Whatever order the rows come in.
    expect(ladderOffset([answer(3, 'fail'), answer(9, 'success'), ...known, answer(6, 'success')], NOW)).toBe(-200);
  });

  it('stays within its limits', () => {
    expect(ladderOffset([...known, ...Array.from({ length: 12 }, (_, i) => answer(30 - i, 'success'))], NOW)).toBe(LADDER.HI);
    expect(ladderOffset([...known, ...Array.from({ length: 6 }, (_, i) => answer(30 - i, 'fail'))], NOW)).toBe(LADDER.LO);
  });

  it('a sitting ends with three quarters of an hour without a puzzle: the next one starts again', () => {
    const morning = [...known, answer(300, 'success'), answer(297, 'success'), answer(294, 'success')];
    expect(ladderOffset(morning, NOW)).toBe(LADDER.START);
    expect(ladderOffset([...morning, answer(2, 'success')], NOW)).toBe(-150);
    // Twenty minutes between two answers is one sitting.
    expect(ladderOffset([...known, answer(40, 'success'), answer(20, 'success'), answer(1, 'success')], NOW)).toBe(-50);
  });

  it('is moved only by new puzzles answered in practice: not by a check, the test block, a review, a hint or a skip', () => {
    const rows = [
      ...known,
      answer(9, 'success', { context: 'check' }), answer(8, 'success', { context: 'test' }), answer(7, 'success', { fresh: false }),
      answer(6, 'assisted'), answer(5, 'skipped'), answer(4, 'success', { exerciseKind: 'own-move' }), answer(3, 'success', { context: 'apply' }),
    ];
    expect(ladderOffset(rows, NOW)).toBe(-150);
  });

  it('the test block aims at the level itself, with the same floor', () => {
    expect(levelAim(1600)).toEqual({ target: 1600, window: 150, floor: 1300 });
  });
});

describe('while the level is a guess the ladder finds the person (ADR-067)', () => {
  it('a solve is worth three steps and the top is higher, until the level rests on twelve answers', () => {
    expect(ladderOffset([answer(3, 'success')], NOW)).toBe(-50);
    expect(ladderOffset([answer(9, 'success'), answer(6, 'success'), answer(3, 'success')], NOW)).toBe(250);
    expect(ladderOffset(Array.from({ length: 6 }, (_, i) => answer(30 - i, 'success')), NOW)).toBe(LADDER.UNSURE_HI);
    // A miss takes the same step down as ever.
    expect(ladderOffset([answer(6, 'success'), answer(3, 'fail')], NOW)).toBe(-150);
    expect(ladderOffset([answer(6, 'fail'), answer(3, 'fail')], NOW)).toBe(LADDER.LO);
  });

  it('someone new and strong is asked a puzzle 400 over the starting level by the fifth', () => {
    const solved = Array.from({ length: 4 }, (_, i) => answer(20 - i, 'success'));
    expect(ladderAim(800, solved, NOW).target).toBe(1200);
  });

  it('what was climbed is kept when the level becomes sure: the rung only stops rising above the usual top', () => {
    // Eleven answers known before the sitting; six solves in it. The first is the twelfth answer, the rest count as sure.
    const before = Array.from({ length: 11 }, (_, i) => answer(24 * 60 + i, 'success', { context: 'test' }));
    const first = [...before, answer(12, 'success')];
    expect(ladderOffset(first, NOW)).toBe(-50);
    expect(ladderOffset([...first, answer(10, 'success')], NOW)).toBe(0);
    // Climbed to 400 while unsure, then sure: it stays, and a miss brings it down.
    const climbed = [...Array.from({ length: 7 }, (_, i) => answer(30 - i, 'success')), ...Array.from({ length: 5 }, (_, i) => answer(20 - i, 'success', { context: 'test' }))];
    expect(ladderOffset([...climbed, answer(5, 'success')], NOW)).toBe(LADDER.UNSURE_HI);
    expect(ladderOffset([...climbed, answer(5, 'success'), answer(3, 'fail')], NOW)).toBe(LADDER.UNSURE_HI - LADDER.DOWN);
  });

  it('the last position of a session is over the level and never drawn from near it', () => {
    expect(stretchAim(1600)).toEqual({ target: 1800, window: 60, floor: 1700 });
    expect(stretchAim(800).target).toBe(1000);
  });
});

describe('named answers (ADR-083)', () => {
  it('a named answer does not move the rung', () => {
    const sitting = [answer(5, 'success'), answer(3, 'fail')];
    expect(ladderOffset([...known, ...sitting, answer(1, 'success', { named: true })], NOW)).toBe(ladderOffset([...known, ...sitting], NOW));
  });
});

describe('warm-up answers (ADR-108)', () => {
  it('a warm-up answer does not move the rung, and the warm-up is aimed 200 under the level', () => {
    const sitting = [answer(5, 'success'), answer(3, 'fail')];
    expect(ladderOffset([...known, ...sitting, answer(1, 'success', { context: 'warmup' })], NOW)).toBe(ladderOffset([...known, ...sitting], NOW));
    expect(warmupAim(800).target).toBe(600);
  });
});
