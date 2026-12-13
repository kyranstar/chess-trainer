import { describe, expect, it } from 'vitest';
import { CONCEPTS } from '../content';
import type { Attempt, SessionBlock, SessionRecord } from '../db/types';
import { conceptStatuses } from '../learn/curriculum';
import { dayLine } from './dayLine';
import { trainedDays } from '../progress/streak';
import { carryFrom, countPosition, planSession, positionWeight, practiceWorth, PRACTICE_POSITIONS, RUN_MOST } from './session';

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

describe('a run counts by the moves it asked (ADR-093)', () => {
  const run = (exerciseKind: Attempt['exerciseKind'], played: number, themes: string[] = []) => ({ exerciseKind, played: Array.from({ length: played }, () => 'e2e4'), themes });

  it('a play-out by its moves of his, an opening run by its moves past the repertoire, two to a position, 1 to 3', () => {
    // Six of his moves and five replies: 3. Stopped on his first or second move: 1.
    expect(positionWeight(run('playout', 11, ['passed']))).toBe(3);
    expect(positionWeight(run('playout', 2, ['stopped:1']))).toBe(1);
    expect(positionWeight(run('playout', 3, ['stopped:2']))).toBe(1);
    expect(positionWeight(run('playout', 5, ['stopped:3']))).toBe(2);
    // An opening run: four past the repertoire is 2, one or two is 1, none still 1.
    expect(positionWeight(run('opening-run', 20, ['past:4']))).toBe(2);
    expect(positionWeight(run('opening-run', 12, ['past:1']))).toBe(1);
    expect(positionWeight(run('opening-run', 8, ['past:0']))).toBe(1);
    // Never more than 3, whatever a later run asks.
    expect(positionWeight(run('opening-run', 30, ['past:9']))).toBe(RUN_MOST);
    // A repertoire move recalled inside a run counts nothing; anything else 1.
    expect(positionWeight(run('opening', 1, ['in-run']))).toBe(0);
    expect(positionWeight(run('opening', 1, []))).toBe(1);
    expect(positionWeight(run('puzzle', 3))).toBe(1);
  });

  it('a run fills its worth of the count, and the part ends at the last', () => {
    let s = day('2026-12-13', [blk({ positions: 8, status: 'active' })]);
    s = countPosition(s, 0, T0, 3);
    expect(s.blocks[0]!.positionsDone).toBe(3);
    s = countPosition(s, 0, T0, 2);
    expect(s.blocks[0]!.positionsDone).toBe(5);
    s = countPosition(countPosition(s, 0, T0, 2), 0, T0, 3);
    expect(s.blocks[0]).toMatchObject({ positionsDone: 8, status: 'done' });
  });

  it('on a day with a lesson every practice turn fills one, so the practice after the lesson keeps its eight', () => {
    expect(practiceWorth(3, false)).toBe(3);
    expect(practiceWorth(3, true)).toBe(1);
    expect(practiceWorth(1, true)).toBe(1);
  });

  it('a day counts by the same worth: a full play-out is three of the five, repertoire moves in a run none', () => {
    const ts = new Date(2026, 11, 13, 9, 0, 0).getTime();
    const at = (x: ReturnType<typeof run>, i: number) => ({ ...x, ts: ts + i * 1000, outcome: 'success' }) as Attempt;
    const playout = at(run('playout', 11, ['passed']), 0);
    const twoMore = [at(run('puzzle', 3), 1), at(run('puzzle', 3), 2)];
    expect([...trainedDays([playout, ...twoMore], [])]).toEqual(['2026-12-13']);
    expect([...trainedDays([playout, twoMore[0]!], [])]).toEqual([]);
    const recalls = Array.from({ length: 8 }, (_, i) => at(run('opening', 1, ['in-run']), 10 + i));
    expect([...trainedDays([...recalls, at(run('opening-run', 20, ['past:4']), 20)], [])]).toEqual([]);
  });
});
