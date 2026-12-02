import { describe, expect, it } from 'vitest';
import { drawCheck, selectPuzzles } from './select';
import type { Puzzle } from './types';

const pool: Puzzle[] = Array.from({ length: 200 }, (_, i) => ({
  id: `p${i}`, fen: '', moves: '', rating: 600 + i * 8, rd: 75, pop: 90, plays: 1000,
  themes: [i % 2 ? 'fork' : 'pin', i % 5 === 0 ? 'short' : 'long'], game: '',
  opening: i % 10 === 0 ? ['Italian_Game'] : undefined,
}));

describe('puzzle selection', () => {
  it('is deterministic for the same seed and differs across seeds', () => {
    const a = selectPuzzles(pool, { themes: ['fork'], target: 1200, count: 5, exclude: new Set(), seed: '2026-11-10' });
    const b = selectPuzzles(pool, { themes: ['fork'], target: 1200, count: 5, exclude: new Set(), seed: '2026-11-10' });
    const c = selectPuzzles(pool, { themes: ['fork'], target: 1200, count: 5, exclude: new Set(), seed: '2026-11-11' });
    expect(a.map((p) => p.id)).toEqual(b.map((p) => p.id));
    expect(a.map((p) => p.id)).not.toEqual(c.map((p) => p.id));
  });

  it('respects theme, never returns excluded (already seen) puzzles, and stays near the target', () => {
    const exclude = new Set(pool.filter((p) => p.rating < 1250).map((p) => p.id));
    const out = selectPuzzles(pool, { themes: ['fork'], target: 1200, count: 6, exclude, seed: 's' });
    expect(out).toHaveLength(6);
    for (const p of out) {
      expect(p.themes).toContain('fork');
      expect(exclude.has(p.id)).toBe(false);
      expect(Math.abs(p.rating - 1200)).toBeLessThanOrEqual(150);
    }
  });

  it('widens the rating window rather than returning nothing', () => {
    const out = selectPuzzles(pool, { themes: ['pin'], target: 3000, count: 3, exclude: new Set(), seed: 's' });
    expect(out).toHaveLength(3);
  });

  it('can select by opening family and by fixed band', () => {
    const it = selectPuzzles(pool, { openings: ['Italian_Game'], target: 1000, count: 4, exclude: new Set(), seed: 's' });
    expect(it.every((p) => p.opening?.includes('Italian_Game'))).toBe(true);
    const band = selectPuzzles(pool, { themes: ['fork'], band: { lo: 900, hi: 1300 }, target: 1100, count: 50, exclude: new Set(), seed: 's' });
    expect(band.length).toBeGreaterThan(0);
    expect(band.every((p) => p.rating >= 900 && p.rating < 1300)).toBe(true);
  });

  it('draws a one-move puzzle only where mate in one is what is asked for (ADR-065)', () => {
    const mates: Puzzle[] = Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, fen: '', moves: '', rating: 1190 + i, rd: 75, pop: 90, plays: 1000, themes: ['mateIn1', 'oneMove', 'backRankMate'], game: '' }));
    const longer: Puzzle = { id: 'two', fen: '', moves: '', rating: 1500, rd: 75, pop: 90, plays: 1000, themes: ['backRankMate', 'mateIn2'], game: '' };
    const both = [...mates, longer];
    expect(selectPuzzles(both, { themes: ['backRankMate'], target: 1200, count: 3, exclude: new Set(), seed: 's' }).map((p) => p.id)).toEqual(['two']);
    expect(selectPuzzles(both, { themes: ['mateIn1'], target: 1200, count: 3, exclude: new Set(), seed: 's' })).toHaveLength(3);
    expect(selectPuzzles(both, { openings: [], target: 1200, count: 30, exclude: new Set(), seed: 's' }).map((p) => p.id)).toEqual(['two']);
  });

  it('looks as near the target as the window says, and under the floor only when nothing else is left', () => {
    const near = selectPuzzles(pool, { themes: ['fork'], target: 1200, window: 40, count: 3, exclude: new Set(), seed: 's' });
    expect(near).toHaveLength(3);
    for (const p of near) expect(Math.abs(p.rating - 1200)).toBeLessThanOrEqual(40);
    // Everything from 1150 up has been seen: without a floor the draw falls to what is nearest below.
    const seenAbove = new Set(pool.filter((p) => p.rating >= 1150).map((p) => p.id));
    const fell = selectPuzzles(pool, { themes: ['fork'], target: 1500, window: 40, count: 2, exclude: seenAbove, seed: 's' });
    expect(fell.every((p) => p.rating < 1150)).toBe(true);
    // With one left above the floor, that one is drawn although it is further off than a hundred below.
    const oneLeft = new Set([...seenAbove].filter((id) => id !== 'p199'));
    const kept = selectPuzzles(pool, { themes: ['fork'], target: 1300, window: 40, floor: 1200, count: 2, exclude: oneLeft, seed: 's' });
    expect(kept.map((p) => p.id)).toEqual(['p199']);
    // Nothing at or above the floor: rather something easy than nothing.
    expect(selectPuzzles(pool, { themes: ['fork'], target: 1300, window: 40, floor: 1200, count: 2, exclude: seenAbove, seed: 's' })).toHaveLength(2);
  });

  it('passes over a puzzle with nothing to find and takes the next one of the draw', () => {
    const forced: Puzzle = { id: 'forced', fen: '8/ppq1r1k1/2nR2pp/3Q1p2/2B5/1Pp3P1/P4P1P/6K1 b - - 3 33', moves: 'e7e1 g1g2 e1e8 d6d7 c7d7 d5d7', rating: 1200, rd: 75, pop: 90, plays: 1000, themes: ['fork'], game: '' };
    const real: Puzzle = { id: 'real', fen: '3q1rk1/pp2bppp/2rp1n2/1N2n3/2P2B2/1P3PP1/P5BP/R2Q1RK1 w - - 1 16', moves: 'b5a7 d8b6 g1h1 b6a7', rating: 1900, rd: 75, pop: 90, plays: 1000, themes: ['fork'], game: '' };
    expect(selectPuzzles([forced, real], { themes: ['fork'], target: 1200, count: 2, exclude: new Set(), seed: 's' }).map((p) => p.id)).toEqual(['real']);
    expect(selectPuzzles([forced], { themes: ['fork'], target: 1200, count: 1, exclude: new Set(), seed: 's' })).toEqual([]);
  });

  it('returns fewer than asked when the pool is exhausted', () => {
    const out = selectPuzzles(pool, { themes: ['nope'], target: 1000, count: 3, exclude: new Set(), seed: 's' });
    expect(out).toEqual([]);
  });
});

describe("a check's positions (ADR-067)", () => {
  // Positions that pass the "worth asking" filter: the start position with a quiet first move.
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1';
  const some = (ratings: number[]): Puzzle[] => ratings.map((rating, i) => ({ id: `c${i}`, fen: START, moves: 'e7e5 g1f3', rating, rd: 75, pop: 90, plays: 1000, themes: ['hangingPiece'], game: '' }));
  const ask = { themes: ['hangingPiece'], target: 500, count: 5, exclude: new Set<string>(), seed: 's', reach: 600 };

  it('stays in its band when the band holds enough', () => {
    const r = drawCheck(some([450, 500, 550, 600, 650, 700, 900]), { ...ask, band: { lo: 400, hi: 800 } });
    expect(r.band).toEqual({ lo: 400, hi: 800 });
    expect(r.set).toHaveLength(5);
    expect(r.set.every((p) => p.rating < 800)).toBe(true);
  });

  it('reaches upward, as little as it must, where the topic has too few, and says which band it ended with', () => {
    const r = drawCheck(some([450, 500, 550, 820, 880, 1050, 1300]), { ...ask, band: { lo: 400, hi: 800 } });
    expect(r.band).toEqual({ lo: 400, hi: 900 });
    expect(r.set.map((p) => p.rating).sort((a, b) => a - b)).toEqual([450, 500, 550, 820, 880]);
  });

  it('never reaches under the band, and gives up after its reach', () => {
    const r = drawCheck(some([300, 350, 450, 500, 2000, 2100, 2200]), { ...ask, band: { lo: 400, hi: 800 } });
    expect(r.band.lo).toBe(400);
    expect(r.band.hi).toBe(1400);
    expect(r.set.map((p) => p.rating).sort((a, b) => a - b)).toEqual([450, 500]);
  });
});
