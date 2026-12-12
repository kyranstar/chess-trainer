import { describe, expect, it } from 'vitest';
import { CONCEPTS } from '../content';
import type { SessionBlock, SessionRecord } from '../db/types';
import { conceptStatuses } from '../learn/curriculum';
import { dayLine } from './dayLine';
import { carryFrom, countPosition, planSession, PRACTICE_POSITIONS } from './session';

const T0 = new Date(2026, 11, 12, 9, 0, 0).getTime();
const blk = (over: Partial<SessionBlock>): SessionBlock => ({ kind: 'apply', budgetSec: 480, spentSec: 0, status: 'pending', conceptId: null, reason: '', notice: null, attemptUuids: [], ...over });
const day = (date: string, blocks: SessionBlock[], createdAt = T0): SessionRecord => ({ id: date, kind: 'study', date, createdAt, updatedAt: createdAt, budgetMin: 15, plannerVersion: 'planner-v5', status: 'done', blocks });
const plan = (over: Partial<Parameters<typeof planSession>[0]> = {}) =>
  planSession({ id: 's1', now: T0, budgetMin: 15, statuses: conceptStatuses(CONCEPTS, [], []), dueCount: 40, online: true, ...over });

describe('review and practice end on a count (ADR-085)', () => {
  it('plans a review of five however long the pile is, and practice of eight', () => {
    const s = plan();
    const review = s.blocks.find((b) => b.kind === 'review')!;
    expect(review.positions).toBe(5);
    expect(review.reason).toBe('5 positions you missed before, from your own games first.');
    expect(s.blocks.find((b) => b.kind === 'apply')!.positions).toBe(PRACTICE_POSITIONS);
    expect(plan({ dueCount: 2 }).blocks[0]!.positions).toBe(2);
  });

  it('counts each position, and never past the last', () => {
    let s = day('2026-12-12', [blk({ positions: 2, status: 'active' })]);
    s = countPosition(s, 0, T0);
    expect(s.blocks[0]!.positionsDone).toBe(1);
    s = countPosition(countPosition(s, 0, T0), 0, T0);
    expect(s.blocks[0]!.positionsDone).toBe(2);
  });

  it('carries what is left of a practice stopped partway to the next day, first, once', () => {
    const yesterday = day('2026-12-11', [blk({ kind: 'review', positions: 5, positionsDone: 2, status: 'done' }), blk({ positions: 8, positionsDone: 5, status: 'done', conceptId: 'tactics.double-attack', topic: true })]);
    const carry = carryFrom([yesterday], '2026-12-12');
    expect(carry).toEqual({ left: 3, conceptId: 'tactics.double-attack', topic: true });
    const s = plan({ carry });
    expect(s.blocks[0]).toMatchObject({ kind: 'apply', carry: true, positions: 3, conceptId: 'tactics.double-attack', reason: 'Finish yesterday’s 3.' });
    expect(s.blocks.slice(1).map((b) => b.kind)).toEqual(['review', 'learn', 'apply', 'test']);
    expect(dayLine(s).line).toMatch(/^First yesterday’s last 3\./);
    // What is left of a carried part is not carried again.
    expect(carryFrom([day('2026-12-11', [blk({ carry: true, positions: 3, positionsDone: 1, status: 'done' })])], '2026-12-12')).toBeNull();
  });

  it('carries nothing from a practice finished, never begun, planned on a clock, or from today', () => {
    expect(carryFrom([day('2026-12-11', [blk({ positions: 8, positionsDone: 8, status: 'done' })])], '2026-12-12')).toBeNull();
    expect(carryFrom([day('2026-12-11', [blk({ positions: 8, status: 'skipped' })])], '2026-12-12')).toBeNull();
    expect(carryFrom([day('2026-12-11', [blk({ status: 'done', spentSec: 200 })])], '2026-12-12')).toBeNull();
    expect(carryFrom([day('2026-12-12', [blk({ positions: 8, positionsDone: 3, status: 'done' })])], '2026-12-12')).toBeNull();
    expect(carryFrom([], '2026-12-12')).toBeNull();
  });

  it('only the last study day counts', () => {
    const older = day('2026-12-10', [blk({ positions: 8, positionsDone: 3, status: 'done' })], T0 - 2 * 86_400_000);
    const last = day('2026-12-11', [blk({ positions: 8, positionsDone: 8, status: 'done' })], T0 - 86_400_000);
    expect(carryFrom([older, last], '2026-12-12')).toBeNull();
  });
});
