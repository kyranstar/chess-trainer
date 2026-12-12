import { describe, expect, it } from 'vitest';
import type { Attempt, ReviewState } from '../db/types';
import { applyAttempt, DAY_REVIEW, dayReview, PUZZLE_SOLVED_TIMES, rebuildReviewStates, SCHEDULER_VERSION } from './review';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 10, 12, 0, 0);

function att(over: Partial<Attempt>): Attempt {
  return {
    uuid: over.uuid ?? `u-${over.exerciseId}-${over.ts}`,
    deviceId: 'd', sessionId: null, context: 'practice', exerciseId: 'lichess:a', exerciseKind: 'puzzle',
    contentVersion: 'p@1', conceptId: null, themes: [], rating: 1000, ts: T0, tzOffsetMin: 0, elapsedMs: 1000,
    firstMove: 'e2e4', played: [], mistakes: 0, hints: 0, outcome: 'success', acceptedAlternative: false,
    fresh: true, scheduledReview: false, daysSinceLast: null, schedulerVersion: SCHEDULER_VERSION, ...over,
  };
}

/** A state missed once at `missedAt`, so its recall falls as time passes. */
const missed = (itemId: string, missedAt: number, kind: Attempt['exerciseKind'] = 'puzzle'): ReviewState =>
  applyAttempt(undefined, att({ exerciseId: itemId, exerciseKind: kind, outcome: 'fail', ts: missedAt }))!;

describe('the day’s review: a fixed few (ADR-085)', () => {
  it('asks five, positions from his own games first, then the ones closest to being forgotten', () => {
    const now = T0 + 40 * DAY;
    const due = [
      missed('lichess:old', T0),
      missed('lichess:new', T0 + 30 * DAY),
      missed('kpk:win:8/8', T0 + 10 * DAY, 'endgame'),
      missed('pos:g1:20', T0 + 20 * DAY, 'own-game'),
      missed('pos:g2:12', T0 + 5 * DAY, 'own-game'),
      missed('lesson:x:2', T0 + 35 * DAY, 'lesson-try'),
      missed('lichess:mid', T0 + 25 * DAY),
    ];
    const pick = dayReview(due, now).map((s) => s.itemId);
    expect(pick).toHaveLength(DAY_REVIEW);
    expect(pick.slice(0, 2)).toEqual(['pos:g2:12', 'pos:g1:20']);
    // The longest unseen is the closest to being forgotten.
    expect(pick[2]).toBe('lichess:old');
    expect(pick).not.toContain('lesson:x:2');
  });

  it('asks fewer when fewer are due', () => {
    expect(dayReview([missed('lichess:a', T0)], T0 + 3 * DAY)).toHaveLength(1);
    expect(dayReview([], T0)).toEqual([]);
  });

  it(`a pack puzzle solved ${PUZZLE_SOLVED_TIMES} times in a row leaves review; a miss resets the count`, () => {
    const id = 'lichess:p';
    const log = [
      att({ exerciseId: id, outcome: 'fail', ts: T0 }),
      att({ exerciseId: id, outcome: 'success', ts: T0 + 2 * DAY, daysSinceLast: 2 }),
      att({ exerciseId: id, outcome: 'fail', ts: T0 + 4 * DAY, daysSinceLast: 2 }),
      att({ exerciseId: id, outcome: 'success', ts: T0 + 6 * DAY, daysSinceLast: 2 }),
      att({ exerciseId: id, outcome: 'success', ts: T0 + 8 * DAY, daysSinceLast: 2 }),
    ];
    const before = rebuildReviewStates(log).get(id)!;
    expect(before.streak).toBe(2);
    expect(before.retired).toBeUndefined();
    const after = rebuildReviewStates([...log, att({ exerciseId: id, outcome: 'success', ts: T0 + 10 * DAY, daysSinceLast: 2 })]).get(id)!;
    expect(after.streak).toBe(PUZZLE_SOLVED_TIMES);
    expect(after.retired).toBe('graduated');
  });

  it('a position from his own games solved three times in a row stays until it graduates', () => {
    const id = 'pos:g1:20';
    const log = [att({ exerciseId: id, exerciseKind: 'own-game', outcome: 'fail', ts: T0 })];
    for (let k = 1; k <= 3; k++) log.push(att({ exerciseId: id, exerciseKind: 'own-game', outcome: 'success', ts: T0 + 2 * k * DAY, daysSinceLast: 2 }));
    expect(rebuildReviewStates(log).get(id)!.retired).toBeUndefined();
  });
});
