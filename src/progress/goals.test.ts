import { describe, expect, it } from 'vitest';
import { fenAtPly } from '../games/playout';
import type { Attempt } from '../db/types';
import type { GameEvent, GameRecord } from '../games/types';
import { earlyGoal, goalsOf, lossGoal } from './goals';

// 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Bxf7+?? Kxf7, then quiet moves: 14 of his moves, the 4th loses material.
const LINE = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'c4f7', 'e8f7'];
const MOVES = [...LINE, ...Array.from({ length: 5 }, () => ['b1c3', 'f7g8', 'c3b1', 'g8f7']).flat()];

function game(id: string, date: string, lost: boolean, over: Partial<GameRecord> = {}): GameRecord {
  const plies = MOVES.map((_, i) => i).filter((i) => i % 2 === 0).slice(0, 14);
  const ev = {
    ply: 6, fen: fenAtPly({ moves: MOVES }, 6), played: 'c4f7', playedSan: 'Bxf7+', best: 'e1g1', bestSan: 'O-O', bestLine: 'O-O', bestWp: 55, secondWp: 54,
    playedWp: 20, loss: 35, clock: null, opportunity: null, missed: false, majorError: true, errorLabel: 'loses-material', refutation: 'Kxf7', drill: false,
  } as unknown as GameEvent;
  return {
    id, source: 'chess.com', url: null, date, endDate: date, endTime: null, timeControl: '300', timeClass: 'blitz', color: 'white', rated: true,
    result: 'loss', termination: null, playerRating: 1, opponentRating: 1, opponent: 'x', moves: MOVES, clocks: null, importedAt: 0, updatedAt: 0, analysisKey: 'k',
    analysis: {
      decisions: plies.map((p) => [p, lost && p === 6 ? 35 : 0, null]),
      events: lost ? [ev] : [],
      facts: plies.map((p) => ({ ply: p, wp: 50, played: 0, best: 0 })),
    },
    ...over,
  } as unknown as GameRecord;
}

/** n games on days counting up from `from`, the first `lossy` of them with the loss. */
function games(prefix: string, from: string, n: number, lossy: number, over: Partial<GameRecord> = {}): GameRecord[] {
  const d0 = new Date(`${from}T12:00:00Z`).getTime();
  return Array.from({ length: n }, (_, i) => game(`${prefix}${i}`, new Date(d0 + i * 86_400_000).toISOString().slice(0, 10), i < lossy, over));
}

describe('the goal for material lost to a move (ADR-097)', () => {
  const before = games('b', '2026-10-01', 20, 10);
  it('is set from the 20 games before the start, 0.6 of their rate', () => {
    const g = lossGoal(before, '2026-12-13')!;
    // 10 losses in 280 moves: 1.4 per 40, the goal 0.8.
    expect(g).toMatchObject({ timeClass: 'blitz', before: { games: 20, per40: 1.4 }, target: 0.8, since: { games: 0, per40: null }, met: null });
  });
  it('is open until 20 games are played from the start, then reached or not', () => {
    expect(lossGoal([...before, ...games('a', '2026-12-13', 4, 0)], '2026-12-13')).toMatchObject({ since: { games: 4, per40: 0 }, met: null });
    expect(lossGoal([...before, ...games('a', '2026-12-13', 20, 2)], '2026-12-13')).toMatchObject({ since: { games: 20, per40: 0.3 }, met: true });
    expect(lossGoal([...before, ...games('a', '2026-12-13', 20, 8)], '2026-12-13')).toMatchObject({ since: { games: 20, per40: 1.1 }, met: false });
  });
  it('counts the first 20 games from the start, not the latest', () => {
    const later = [...games('a', '2026-12-13', 20, 0), ...games('z', '2027-02-01', 10, 10)];
    expect(lossGoal([...before, ...later], '2026-12-13')).toMatchObject({ since: { games: 20, per40: 0 }, met: true });
  });
  it('takes the time control where more was lost, and needs 10 games before', () => {
    const rapid = games('r', '2026-10-01', 20, 0, { timeClass: 'rapid' });
    expect(lossGoal([...rapid, ...before], '2026-12-13')!.timeClass).toBe('blitz');
    expect(lossGoal(games('b', '2026-10-01', 9, 9), '2026-12-13')).toBeNull();
    expect(lossGoal(rapid, '2026-12-13')).toBeNull();
  });
  it('is never above the rate over all the games before', () => {
    // The last 20 at 2.9 per 40, 40 clean games before them: 0.6 of 2.9 is 1.7, all of them 1.0.
    const g = lossGoal([...games('c', '2026-06-01', 40, 0), ...games('b', '2026-10-01', 20, 20)], '2026-12-13')!;
    expect(g.before.per40).toBe(2.9);
    expect(g.target).toBe(1);
  });
});

describe('the goal for big errors by move 10 (ADR-097)', () => {
  const before = games('b', '2026-10-01', 20, 11);
  it('is half the share of games with one in the 20 before', () => {
    expect(earlyGoal(before, '2026-12-13', 'white', LINE)).toMatchObject({ before: { games: 20, early: 11 }, target: 5, since: { games: 0, early: 0 }, met: null });
  });
  it('is decided by the first 20 games in the line from the start', () => {
    expect(earlyGoal([...before, ...games('a', '2026-12-13', 20, 5)], '2026-12-13', 'white', LINE)).toMatchObject({ since: { games: 20, early: 5 }, met: true });
    expect(earlyGoal([...before, ...games('a', '2026-12-13', 20, 6)], '2026-12-13', 'white', LINE)).toMatchObject({ since: { games: 20, early: 6 }, met: false });
    expect(earlyGoal([...before, ...games('a', '2026-12-13', 7, 6)], '2026-12-13', 'white', LINE)!.met).toBeNull();
  });
  it('counts only games in the line, on the side', () => {
    expect(earlyGoal(before, '2026-12-13', 'black', LINE)).toBeNull();
    expect(earlyGoal(before, '2026-12-13', 'white', ['d2d4', 'd7d5', 'c2c4', 'e7e6'])).toBeNull();
  });
});

describe('the goals in force', () => {
  const at = (id: string, ts: number) => ({ uuid: id, exerciseId: id, ts, outcome: 'success' }) as unknown as Attempt;
  const day = (ts: number) => new Date(ts).toISOString().slice(0, 10);
  const ts = (d: string) => new Date(`${d}T12:00:00Z`).getTime();
  const history = games('b', '2026-10-01', 20, 11);
  it('start on the day of the first run of each kind', () => {
    const out = goalsOf(history, [at('lichess:1', ts('2026-11-01')), at('orun:white:e2e4,e7e5,g1f3,b8c6,f1c4', ts('2026-12-14')), at('playout:g1:6', ts('2026-12-13')), at('playout:g2:6', ts('2026-12-20'))], day);
    expect(out.map((g) => [g.kind, g.start])).toEqual([['loss', '2026-12-13'], ['early', '2026-12-14']]);
  });
  it('none before a run', () => {
    expect(goalsOf(history, [at('lichess:1', ts('2026-11-01'))], day)).toEqual([]);
  });
});
