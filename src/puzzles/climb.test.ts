import { describe, expect, it } from 'vitest';
import type { Attempt } from '../db/types';
import { CLIMB, CLIMB_RESUME_MS, climbBest, climbId, climbResults, climbStart, climbState, isClimb, resumableClimb } from './climb';

let n = 0;
const at = (o: Partial<Attempt>): Attempt => ({
  uuid: `u${++n}`, deviceId: 'd', sessionId: null, context: 'practice', exerciseId: `lichess:p${n}`, exerciseKind: 'puzzle', contentVersion: 'p@1', conceptId: null, themes: [],
  rating: 1000, ts: n, tzOffsetMin: 0, elapsedMs: 1, firstMove: null, played: [], mistakes: 0, hints: 0, outcome: 'success', acceptedAlternative: false,
  fresh: true, scheduledReview: false, daysSinceLast: null, schedulerVersion: 'v', ...o,
});

describe('the climb', () => {
  it('starts 300 under the level, on a step of 50, never under the floor', () => {
    expect(climbStart(1379)).toBe(1100);
    expect(climbStart(1625)).toBe(1350);
    expect(climbStart(500)).toBe(CLIMB.FLOOR);
  });

  it('goes 50 higher after a solve, keeps the height after a miss, and ends at the third miss', () => {
    const s = (o: Attempt['outcome'], rating: number) => ({ outcome: o, rating });
    expect(climbState(1100, [])).toEqual({ height: 1100, misses: 0, top: null, over: false });
    const answers = [s('success', 1110), s('success', 1140), s('fail', 1200), s('skipped', 1200), s('success', 1195), s('fail', 1250)];
    expect(climbState(1100, answers)).toEqual({ height: 1250, misses: 2, top: 1195, over: false });
    expect(climbState(1100, [...answers, s('fail', 1250)])).toMatchObject({ misses: 3, over: true, top: 1195 });
  });

  it('reads each climb from the answers, and the best across them', () => {
    const a = climbId('2026-12-13', 1);
    const b = climbId('2026-12-14', 2);
    expect(isClimb({ sessionId: a })).toBe(true);
    expect(isClimb({ sessionId: 's1' })).toBe(false);
    expect(isClimb({ sessionId: null })).toBe(false);
    const list = [
      at({ sessionId: a, rating: 1100 }), at({ sessionId: a, rating: 1350 }), at({ sessionId: a, rating: 1500, outcome: 'fail' }),
      at({ sessionId: 's1', rating: 1900 }), at({ sessionId: null, rating: 1800 }),
      at({ sessionId: b, rating: 1300 }), at({ sessionId: b, rating: 1400 }),
    ];
    expect(climbResults(list).map((r) => [r.id, r.top])).toEqual([[a, 1350], [b, 1400]]);
    expect(climbBest(list)?.top).toBe(1400);
    expect(climbBest(list, b)?.top).toBe(1350);
    expect(climbBest([])).toBeNull();
  });
});

describe('a climb left by a reload (ADR-111)', () => {
  const T = new Date(2026, 11, 14, 20).getTime();
  const id = climbId('2026-12-14', T, 1200);
  const ans = (ts: number, outcome: Attempt['outcome'], sessionId = id) => ({ uuid: String(ts), ts, sessionId, outcome, rating: 1200 }) as Attempt;
  it('goes on from its answers: the same id, start and height', () => {
    const r = resumableClimb([ans(T + 1000, 'success'), ans(T + 2000, 'fail')], '2026-12-14', T + 60_000);
    expect(r).toMatchObject({ id, start: 1200 });
    expect(climbState(r!.start, r!.answers)).toMatchObject({ height: 1250, misses: 1 });
  });
  it('not one that is over, left long ago, from another day, or begun before its start was kept', () => {
    expect(resumableClimb([ans(T + 1, 'fail'), ans(T + 2, 'fail'), ans(T + 3, 'fail')], '2026-12-14', T + 60_000)).toBeNull();
    expect(resumableClimb([ans(T + 1, 'success')], '2026-12-14', T + CLIMB_RESUME_MS + 10)).toBeNull();
    expect(resumableClimb([ans(T + 1, 'success')], '2026-12-15', T + 60_000)).toBeNull();
    expect(resumableClimb([ans(T + 1, 'success', climbId('2026-12-14', T))], '2026-12-14', T + 60_000)).toBeNull();
  });
});
