import { describe, expect, it } from 'vitest';
import type { Attempt } from '../db/types';
import { bandOf, endgameAccuracy, estimateLevel, LEVEL_NEW, LEVEL_PRIOR, LEVEL_STARTS, LOW_START_FROM, PROVISIONAL_N, retention, startLevel, unseenAccuracy, wilson } from './metrics';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 10, 12);
let k = 0;
function att(over: Partial<Attempt>): Attempt {
  k++;
  return {
    uuid: `u${k}`, deviceId: 'd', sessionId: null, context: 'test', exerciseId: `lichess:${k}`, exerciseKind: 'puzzle',
    contentVersion: 'p@1', conceptId: null, themes: ['fork'], rating: 1000, ts: T0, tzOffsetMin: 0, elapsedMs: 1000,
    firstMove: 'e2e4', played: [], mistakes: 0, hints: 0, outcome: 'success', acceptedAlternative: false,
    fresh: true, scheduledReview: false, daysSinceLast: null, schedulerVersion: 's', ...over,
  };
}

describe('wilson interval', () => {
  it('matches known values and stays inside [0,1]', () => {
    const w = wilson(8, 10);
    expect(w.lo).toBeCloseTo(0.49, 2);
    expect(w.hi).toBeCloseTo(0.943, 2);
    expect(wilson(0, 5).lo).toBe(0);
    expect(wilson(5, 5).hi).toBe(1);
  });
  it('is undefined-safe for n = 0', () => {
    expect(wilson(0, 0)).toEqual({ lo: 0, hi: 1 });
  });
});

describe('unseen puzzle accuracy', () => {
  it('counts only first-ever attempts; hints and wrong moves are not successes', () => {
    const log = [
      att({ outcome: 'success' }),
      att({ outcome: 'fail' }),
      att({ outcome: 'assisted', hints: 1 }),
      att({ outcome: 'success', fresh: false }), // a repeat: excluded
      att({ outcome: 'success', fresh: false, scheduledReview: true }), // a review: excluded
      att({ outcome: 'skipped' }), // excluded, reported separately
      att({ outcome: 'success', exerciseKind: 'lesson-try' }), // guided lesson example: excluded
    ];
    const m = unseenAccuracy(log);
    expect(m.n).toBe(3);
    expect(m.successes).toBe(1);
    expect(m.rate).toBeCloseTo(1 / 3);
    expect(m.excluded).toEqual({ repeats: 2, skipped: 1, guided: 1 });
    expect(m.attemptUuids).toHaveLength(3);
  });

  it('reports insufficient data instead of a rate when nothing qualifies', () => {
    const m = unseenAccuracy([att({ fresh: false })]);
    expect(m.n).toBe(0);
    expect(m.rate).toBeNull();
    expect(m.confidence).toBe('none');
  });

  it(`is provisional below ${PROVISIONAL_N} observations`, () => {
    const few = unseenAccuracy(Array.from({ length: PROVISIONAL_N - 1 }, () => att({})));
    expect(few.confidence).toBe('provisional');
    const enough = unseenAccuracy(Array.from({ length: PROVISIONAL_N }, () => att({})));
    expect(enough.confidence).toBe('ok');
  });

  it('filters by theme, rating band and period', () => {
    const log = [
      att({ themes: ['fork'], rating: 900, ts: T0 }),
      att({ themes: ['pin'], rating: 900, ts: T0 }),
      att({ themes: ['fork', 'pin'], rating: 1500, ts: T0 - 40 * DAY, outcome: 'fail' }),
    ];
    expect(unseenAccuracy(log, { themes: ['fork'] }).n).toBe(2);
    expect(unseenAccuracy(log, { themes: ['fork'], band: bandOf(900) }).n).toBe(1);
    expect(unseenAccuracy(log, { since: T0 - 30 * DAY }).n).toBe(2);
  });
});

describe('retention', () => {
  it('uses only scheduled reviews and groups them by the gap since last seen', () => {
    const log = [
      att({ fresh: false, scheduledReview: true, daysSinceLast: 1, outcome: 'success' }),
      att({ fresh: false, scheduledReview: true, daysSinceLast: 5, outcome: 'fail' }),
      att({ fresh: false, scheduledReview: true, daysSinceLast: 30, outcome: 'success' }),
      att({ fresh: false, scheduledReview: false, daysSinceLast: 0, outcome: 'success' }), // early repeat: excluded
      att({ fresh: true }),
    ];
    const r = retention(log);
    expect(r.n).toBe(3);
    expect(r.successes).toBe(2);
    expect(r.buckets.map((b) => [b.label, b.n, b.successes])).toEqual([
      ['1–2 days', 1, 1],
      ['3–7 days', 1, 0],
      ['8–21 days', 0, 0],
      ['22+ days', 1, 1],
    ]);
  });
});

describe('practice level estimate', () => {
  it('starts at the prior with n = 0 and moves toward demonstrated difficulty', () => {
    expect(estimateLevel([])).toEqual({ level: 1200, n: 0 });
    const strong = estimateLevel(Array.from({ length: 12 }, (_, i) => att({ rating: 1700, ts: T0 + i })));
    expect(strong.level).toBeGreaterThan(1500);
    const weak = estimateLevel(Array.from({ length: 12 }, (_, i) => att({ rating: 900, outcome: 'fail', ts: T0 + i })));
    expect(weak.level).toBeLessThan(900);
  });
  it('ignores repeats, reviews, skips, hinted attempts and unrated items, and is order-independent', () => {
    const log = [att({ rating: 1500, ts: T0 }), att({ rating: 1500, ts: T0 + 1, outcome: 'fail' })];
    const noise = [att({ fresh: false, rating: 2500 }), att({ outcome: 'skipped', rating: 2500 }), att({ rating: null }), att({ outcome: 'assisted', hints: 1, rating: 2500 })];
    expect(estimateLevel([...noise, ...log.slice().reverse()])).toEqual(estimateLevel(log));
  });
});

describe('where a level starts (ADR-067)', () => {
  const DAY = 86_400_000;
  it('someone new starts low; a history that began before the rule keeps the start it had', () => {
    const NOW = LOW_START_FROM + 30 * DAY;
    expect(startLevel([], null, NOW)).toBe(LEVEL_NEW);
    expect(LEVEL_NEW).toBeLessThan(LEVEL_PRIOR);
    // With nothing answered the history begins now: a clock before the rule gives the old start, before and after the first answer.
    expect(startLevel([], null, LOW_START_FROM - DAY)).toBe(LEVEL_PRIOR);
    expect(startLevel([att({ ts: LOW_START_FROM + DAY })])).toBe(LEVEL_NEW);
    expect(startLevel([att({ ts: LOW_START_FROM + DAY }), att({ ts: LOW_START_FROM - DAY })])).toBe(LEVEL_PRIOR);
    // Only answers the level is worked out from say when a history began.
    expect(startLevel([att({ ts: LOW_START_FROM - DAY, fresh: false }), att({ ts: LOW_START_FROM - DAY, exerciseKind: 'sense', rating: null }), att({ ts: LOW_START_FROM + DAY })])).toBe(LEVEL_NEW);
  });
  it('what the person said on the way in decides for a new history, and never moves an old one', () => {
    expect(startLevel([], LEVEL_STARTS.new, LOW_START_FROM + DAY)).toBe(500);
    expect(startLevel([att({ ts: LOW_START_FROM + DAY })], LEVEL_STARTS.often)).toBe(1200);
    expect(startLevel([att({ ts: LOW_START_FROM - DAY })], LEVEL_STARTS.new)).toBe(LEVEL_PRIOR);
    expect(startLevel([], 50, LOW_START_FROM + DAY)).toBe(400);
    expect(startLevel([], Number.NaN, LOW_START_FROM + DAY)).toBe(LEVEL_NEW);
    expect(startLevel([], null, LOW_START_FROM + DAY)).toBe(LEVEL_NEW);
  });
  it('the estimate starts there: a miss on an easy puzzle does not leave a new person above it', () => {
    expect(estimateLevel([], LEVEL_NEW)).toEqual({ level: 800, n: 0 });
    expect(estimateLevel([att({ rating: 600, outcome: 'fail', ts: T0 })], LEVEL_NEW).level).toBeLessThan(700);
    // The owner's level is the same number as before the rule: his answers begin in November.
    const old = Array.from({ length: 30 }, (_, i) => att({ rating: 1500, ts: LOW_START_FROM - 20 * DAY + i, outcome: i % 3 ? 'success' : 'fail' }));
    expect(estimateLevel(old, startLevel(old))).toEqual(estimateLevel(old));
  });
});

describe('theoretical endgame accuracy', () => {
  it('counts first-time play-outs only, split by task, and stays out of the puzzle metric', () => {
    const log = [
      att({ exerciseKind: 'endgame', themes: ['kpk', 'win'], rating: null, outcome: 'success' }),
      att({ exerciseKind: 'endgame', themes: ['kpk', 'win'], rating: null, outcome: 'fail' }),
      att({ exerciseKind: 'endgame', themes: ['kpk', 'hold'], rating: null, outcome: 'assisted', hints: 1 }),
      att({ exerciseKind: 'endgame', themes: ['kpk', 'hold'], rating: null, outcome: 'success', fresh: false }),
    ];
    const m = endgameAccuracy(log);
    expect(m.n).toBe(3);
    expect(m.successes).toBe(1);
    expect(m.win).toEqual({ n: 2, successes: 1 });
    expect(m.hold).toEqual({ n: 1, successes: 0 });
    expect(unseenAccuracy(log).n).toBe(0);
    expect(endgameAccuracy([]).confidence).toBe('none');
  });
});

describe('named answers (ADR-083): asked with the topic named, right after its lesson', () => {
  it('a named answer does not move the level', () => {
    const base = [att({ rating: 1100, outcome: 'fail' }), att({ rating: 900 })];
    const withNamed = [...base, att({ rating: 1500, named: true, ts: T0 + DAY })];
    expect(estimateLevel(withNamed)).toEqual(estimateLevel(base));
  });
  it('a named answer is not unseen evidence', () => {
    const r = unseenAccuracy([att({ named: true, themes: ['fork'] })], { themes: ['fork'] });
    expect(r.n).toBe(0);
    expect(r.excluded.guided).toBe(1);
  });
});

describe('warm-up answers (ADR-108): easy positions that open a day with reviews', () => {
  it('a warm-up answer does not move the level and is not unseen evidence', () => {
    const base = [att({ rating: 1100, outcome: 'fail' }), att({ rating: 900 })];
    expect(estimateLevel([...base, att({ rating: 700, context: 'warmup', ts: T0 + DAY })])).toEqual(estimateLevel(base));
    const r = unseenAccuracy([att({ context: 'warmup', themes: ['fork'] })], { themes: ['fork'] });
    expect(r.n).toBe(0);
    expect(r.excluded.guided).toBe(1);
  });
});
