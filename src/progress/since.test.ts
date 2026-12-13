import { describe, expect, it } from 'vitest';
import type { GameRecord } from '../games/types';
import { expectedScore, SINCE, sinceStart } from './since';

let n = 0;
const g = (endDate: string, timeClass: GameRecord['timeClass'], playerRating: number, opponentRating: number | null, result: GameRecord['result']): GameRecord =>
  ({ id: `g${++n}`, endDate, endTime: `${String(n).padStart(4, '0')}`, timeClass, playerRating, opponentRating, result, rated: true, moves: [] } as unknown as GameRecord);

describe('since you started training (ADR-095)', () => {
  it("Elo's expected score", () => {
    expect(expectedScore(500, 500)).toBeCloseTo(0.5);
    expect(expectedScore(900, 500)).toBeCloseTo(10 / 11);
    expect(expectedScore(500, 900)).toBeCloseTo(1 / 11);
  });

  it('splits at the first day and predicts each game from the rating going in', () => {
    const games = [
      g('2026-11-01', 'rapid', 500, 500, 'loss'),
      g('2026-11-09', 'rapid', 480, 480, 'draw'),
      g('2026-11-10', 'rapid', 520, 880, 'win'), // going in 480 against 880: 1/11
      g('2026-11-12', 'rapid', 540, 520, 'win'), // going in 520 against 520: 1/2
    ];
    const [r] = sinceStart(games, '2026-11-10');
    expect(r).toMatchObject({ timeClass: 'rapid', from: 480, to: 540 });
    expect(r!.since.games).toBe(2);
    expect(r!.since.won).toBe(2);
    expect(r!.since.predicted).toBeCloseTo(1 / 11 + 0.5);
    // Before: the first game has only its own rating (500 against 500), the second goes in at 500.
    expect(r!.before).toMatchObject({ games: 2, won: 0.5 });
    expect(r!.before!.predicted).toBeCloseTo(0.5 + expectedScore(500, 480));
  });

  it('shows every time control played since, most games first, and none played only before', () => {
    const games = [
      g('2026-11-12', 'blitz', 400, 400, 'loss'),
      g('2026-11-13', 'blitz', 390, 400, 'loss'),
      g('2026-11-12', 'rapid', 560, 500, 'win'),
      g('2026-10-01', 'daily', 700, 700, 'win'),
    ];
    const rows = sinceStart(games, '2026-11-10');
    expect(rows.map((r) => r.timeClass)).toEqual(['blitz', 'rapid']);
    expect(rows[0]).toMatchObject({ from: null, to: 390, before: null });
    expect(rows[0]!.since.games).toBeLessThan(SINCE.FEW);
  });

  it('counts at most 20 games before, leaves out unrated games and games with no opponent rating or result', () => {
    const before = Array.from({ length: 25 }, (_, i) => g(`2026-10-${String(i + 1).padStart(2, '0')}`, 'rapid', 500, 500, 'win'));
    const games = [...before, g('2026-11-11', 'rapid', 510, null, 'win'), g('2026-11-11', 'rapid', 520, 500, null), g('2026-11-12', 'rapid', 530, 500, 'win'), { ...g('2026-11-12', 'rapid', 900, 500, 'win'), rated: false }];
    const [r] = sinceStart(games, '2026-11-10');
    expect(r!.before!.games).toBe(SINCE.BEFORE);
    expect(r!.since.games).toBe(1);
    expect(r!.to).toBe(530);
  });

  it('is empty before training began', () => {
    expect(sinceStart([g('2026-11-12', 'rapid', 500, 500, 'win')], null)).toEqual([]);
  });
});
