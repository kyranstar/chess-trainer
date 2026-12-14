import { describe, expect, it } from 'vitest';
import type { Attempt } from '../db/types';
import { cardDate, dayCard, factsLine, gridLines, shareOfDay, shareText } from './day';
import type { SessionRecord } from '../db/types';

let n = 0;
const at = (o: Partial<Attempt>): Attempt => ({
  uuid: `u${++n}`, deviceId: 'd', sessionId: 's', context: 'apply', exerciseId: `lichess:p${n}`, exerciseKind: 'puzzle', contentVersion: 'p@1', conceptId: null, themes: [],
  rating: 1000, ts: n, tzOffsetMin: 0, elapsedMs: 1, firstMove: null, played: [], mistakes: 0, hints: 0, outcome: 'success', acceptedAlternative: false,
  fresh: true, scheduledReview: false, daysSinceLast: null, schedulerVersion: 'v', ...o,
});

describe("the day's card", () => {
  it('puts each answer in its part, in the order the day runs, and leaves out what was skipped', () => {
    const c = dayCard([
      at({ context: 'apply', outcome: 'fail' }),
      at({ context: 'review', outcome: 'success' }),
      at({ context: 'check', outcome: 'success' }),
      at({ context: 'lesson', exerciseKind: 'lesson-try', exerciseId: 'lesson:x:1', outcome: 'assisted' }),
      at({ context: 'apply', outcome: 'skipped' }),
      at({ context: 'test', outcome: 'fail' }),
    ], { date: '2026-12-08', streak: 1 });
    expect(c.rows).toEqual([
      { part: 'review', marks: ['hit'] },
      { part: 'lesson', marks: ['help'] },
      { part: 'practice', marks: ['miss'] },
      { part: 'test', marks: ['hit', 'miss'] },
    ]);
    expect([c.right, c.total]).toEqual([2, 5]);
  });
  it('takes the hardest position solved from Lichess puzzles only, never from his games or a miss', () => {
    const c = dayCard([
      at({ exerciseId: 'lichess:easy', rating: 900 }),
      at({ exerciseId: 'lichess:hard', rating: 1605 }),
      at({ exerciseId: 'lichess:missed', rating: 1900, outcome: 'fail' }),
      at({ exerciseId: 'lichess:hinted', rating: 1800, outcome: 'assisted' }),
      at({ exerciseId: 'game:abc', exerciseKind: 'own-game', rating: 2000 }),
    ], { date: '2026-12-08', streak: 0 });
    expect(c.hardest).toEqual({ id: 'hard', rating: 1605 });
    expect(dayCard([at({ exerciseKind: 'sense', exerciseId: 'sense:1', rating: null })], { date: '2026-12-08', streak: 0 }).hardest).toBeNull();
  });
  it('wraps a part at ten and names it on its first line only', () => {
    const c = dayCard(Array.from({ length: 12 }, () => at({ context: 'apply' })), { date: '2026-12-08', streak: 0 });
    expect(gridLines(c).map((l) => [l.marks.length, l.part])).toEqual([[10, 'practice'], [2, null]]);
  });
  it('says the run of days from two days', () => {
    const one = dayCard([at({})], { date: '2026-12-08', streak: 1 });
    expect(factsLine(one)).toBe('1 of 1 · hardest solved 1000');
    expect(factsLine({ ...one, streak: 3, hardest: null })).toBe('1 of 1 · 3 days in a row');
  });
  it('is the same date everywhere', () => {
    expect(cardDate('2026-12-08')).toBe('Dec 8');
  });
  it('reads as a grid of squares, the facts and the address', () => {
    const c = dayCard([at({ context: 'review' }), at({ context: 'review', outcome: 'fail' }), at({ context: 'apply', outcome: 'assisted', rating: 1200 })], { date: '2026-12-08', streak: 2 });
    expect(shareText(c, 'https://example.github.io/chess-trainer/')).toBe(
      'Chess Trainer · Dec 8\n🟩⬛ review\n🟨 practice\n1 of 3 · hardest solved 1000 · 2 days in a row\nhttps://example.github.io/chess-trainer/',
    );
  });
});

describe('the warm-up on the card (ADR-108)', () => {
  it('has its own row, first', () => {
    const c = dayCard([at({ context: 'review' }), at({ context: 'warmup' }), at({ context: 'warmup', outcome: 'fail' })], { date: '2026-12-08', streak: 0 });
    expect(c.rows.map((r) => r.part)).toEqual(['warm-up', 'review']);
    expect(c.rows[0]!.marks).toEqual(['hit', 'miss']);
  });
});

describe('what Share today sends (ADR-111)', () => {
  const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
  const a = (uuid: string, ts: number, sessionId: string | null, outcome: Attempt['outcome'] = 'success') => ({ uuid, ts, sessionId, outcome }) as Attempt;
  const session = { id: 's1', date: '2026-12-13' } as SessionRecord;
  it('every answer of today, a climb included, under today\'s date; a session begun before midnight shares only today\'s', () => {
    const list = [a('1', at(13, 23), 's1'), a('2', at(14, 0), 's1'), a('3', at(14, 1), 'climb:2026-12-14:1')];
    const day = shareOfDay(list, session, new Set(), at(14, 2));
    expect(day.date).toBe('2026-12-14');
    expect(day.attempts.map((x) => x.uuid)).toEqual(['2', '3']);
  });
  it('with nothing answered today yet, the session\'s own answers under its own date', () => {
    const list = [a('1', at(13, 22), 's1'), a('2', at(13, 23), 'other')];
    const day = shareOfDay(list, session, new Set(), at(14, 9));
    expect(day).toMatchObject({ date: '2026-12-13' });
    expect(day.attempts.map((x) => x.uuid)).toEqual(['1']);
  });
});
