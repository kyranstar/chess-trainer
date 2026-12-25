import { describe, expect, it } from 'vitest';
import type { Attempt } from '../db/types';
import { at, kindAt, kindOfTurn, MAIA, type MaiaCurves, maiaRating, parseCurves, pickMaia, roundRating } from './maia';
import type { Puzzle } from './types';

const R = [1000, 1150, 1250, 1350, 1450, 1550, 1650, 1750, 1850, 1950, 2100];

let n = 0;
const attempt = (o: Partial<Attempt>): Attempt => ({
  uuid: `u${++n}`, deviceId: 'd', sessionId: null, context: 'practice', exerciseId: `lichess:p${n}`, exerciseKind: 'puzzle', contentVersion: 'p@1', conceptId: null, themes: [],
  rating: 1000, ts: n, tzOffsetMin: 0, elapsedMs: 1, firstMove: null, played: [], mistakes: 0, hints: 0, outcome: 'success', acceptedAlternative: false,
  fresh: true, scheduledReview: false, daysSinceLast: null, schedulerVersion: 'v', ...o,
});
const puzzle = (id: string): Puzzle => ({ id, fen: '8/8/8/8/8/8/8/8 w - - 0 1', moves: 'a1a2 a2a3', rating: 1200, rd: 80, pop: 90, plays: 1000, themes: [], game: '' });

/** A curve that rises linearly from `lo` at 1000 to `hi` at 2100. */
const line = (lo: number, hi: number) => R.map((r) => lo + ((hi - lo) * (r - 1000)) / 1100);

describe('reading a curve', () => {
  it('draws straight lines between the ratings and stays flat past the ends', () => {
    const ys = R.map((_, i) => i / 10);
    expect(at(R, ys, 1000)).toBe(0);
    expect(at(R, ys, 900)).toBe(0);
    expect(at(R, ys, 2500)).toBeCloseTo(1);
    expect(at(R, ys, 1075)).toBeCloseTo(0.05);
    expect(at(R, ys, 1300)).toBeCloseTo(0.25);
  });

  it('parses the per-mille rows of the file', () => {
    const c = parseCurves({ schema: 1, ratings: R, rows: [['a', R.map(() => 500)], ['b', R.map(() => 100), 'e2e4', R.map(() => 300)]] });
    expect(c.byId.get('a')).toEqual({ id: 'a', s: R.map(() => 0.5) });
    expect(c.byId.get('b')?.alt).toBe('e2e4');
    expect(c.byId.get('b')?.a?.[0]).toBe(0.3);
  });
});

describe('the kinds', () => {
  it('is a step up when the answer is rare at his rating and common a few hundred above it', () => {
    const rising = { id: 'x', s: R.map((r) => (r < 1200 ? 0.2 : 0.7)) };
    expect(kindAt(R, rising, 1000)).toBe('step-up');
    // Already common at his rating: nothing to step up to.
    expect(kindAt(R, rising, 1500)).toBe(null);
    // Rare for everyone: too far above him.
    expect(kindAt(R, { id: 'y', s: R.map(() => 0.1) }, 1000)).toBe(null);
  });

  it('is the common mistake when his peers mostly play one wrong move and players above him play it less', () => {
    const c = { id: 'z', s: line(0.2, 0.8), alt: 'e2e4', a: line(0.6, 0.05) };
    expect(kindAt(R, c, 1000)).toBe('common-mistake');
    // A wrong move everyone plays alike is not something players grow out of.
    expect(kindAt(R, { id: 'w', s: line(0.2, 0.3), alt: 'e2e4', a: R.map(() => 0.5) }, 1000)).toBe(null);
  });

  it('takes turns, step up first', () => {
    expect([0, 1, 2, 3].map(kindOfTurn)).toEqual(['step-up', 'common-mistake', 'step-up', 'common-mistake']);
  });
});

describe('his rating as Maia reads his puzzles', () => {
  const curves: MaiaCurves = {
    ratings: R,
    // An easy one, a middling one, a hard one: solved at about 1000, 1500 and 2000.
    byId: new Map([
      ['e', { id: 'e', s: line(0.5, 0.95) }],
      ['m', { id: 'm', s: line(0.1, 0.9) }],
      ['h', { id: 'h', s: line(0.02, 0.5) }],
    ]),
  };
  const answers = (e: boolean, m: boolean, h: boolean, times = 6) =>
    Array.from({ length: times }, () => [
      attempt({ exerciseId: 'lichess:e', outcome: e ? 'success' : 'fail' }),
      attempt({ exerciseId: 'lichess:m', outcome: m ? 'success' : 'fail' }),
      attempt({ exerciseId: 'lichess:h', outcome: h ? 'success' : 'fail' }),
    ]).flat();

  it('rises with what he solves', () => {
    const low = maiaRating(curves, answers(true, false, false)).rating;
    const mid = maiaRating(curves, answers(true, true, false)).rating;
    const high = maiaRating(curves, answers(true, true, true)).rating;
    expect(low).toBeLessThan(mid);
    expect(mid).toBeLessThan(high);
  });

  it('counts only first answers outside the review queue, and stays at the prior with none', () => {
    const seen = answers(true, true, true).map((a) => ({ ...a, fresh: false }));
    const reviews = answers(true, true, true).map((a) => ({ ...a, context: 'review' as const }));
    expect(maiaRating(curves, [...seen, ...reviews])).toEqual({ rating: MAIA.PRIOR_MEAN, answers: 0 });
    expect(maiaRating(curves, [], { mean: 1000, sd: 300 }).rating).toBe(1000);
  });

  it('is said to the nearest 50', () => {
    expect(roundRating(1137)).toBe(1150);
  });
});

describe('picking a Maia puzzle', () => {
  const curves: MaiaCurves = {
    ratings: R,
    byId: new Map([
      ['s1', { id: 's1', s: R.map((r) => (r < 1200 ? 0.2 : 0.8)) }],
      ['s2', { id: 's2', s: R.map((r) => (r < 1200 ? 0.3 : 0.6)) }],
      ['m1', { id: 'm1', s: line(0.2, 0.8), alt: 'e2e4', a: line(0.6, 0.05) }],
      ['n1', { id: 'n1', s: R.map(() => 0.9) }],
    ]),
  };
  const pool = ['s1', 's2', 'm1', 'n1'].map(puzzle);

  it('picks an unseen puzzle of the kind asked, at his rating', () => {
    expect(['s1', 's2']).toContain(pickMaia(pool, curves, 1000, 'step-up', new Set(), 'seed')?.id);
    expect(pickMaia(pool, curves, 1000, 'common-mistake', new Set(), 'seed')?.id).toBe('m1');
    expect(pickMaia(pool, curves, 1000, 'step-up', new Set(['s1', 's2']), 'seed')).toBe(null);
    expect(pickMaia(pool, curves, 1000, 'common-mistake', new Set(['lichess:m1']), 'seed')).toBe(null);
  });

  it('picks the same one for the same seed', () => {
    const a = pickMaia(pool, curves, 1000, 'step-up', new Set(), 'day|3');
    expect(pickMaia(pool, curves, 1000, 'step-up', new Set(), 'day|3')).toEqual(a);
  });
});
