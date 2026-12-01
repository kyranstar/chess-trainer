import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIN_CHOICE, thinPuzzle } from './quality';
import type { Puzzle } from './types';

const puzzle = (id: string, fen: string, moves: string): Puzzle => ({ id, fen, moves, rating: 1400, rd: 75, pop: 90, plays: 1000, themes: [], game: '' });

describe('puzzles with nothing to find (ADR-065)', () => {
  it('a first move chosen from two legal moves is forced', () => {
    // After 33...Re1+ White has Kg2 and Bf1: the "puzzle" is getting out of check.
    expect(thinPuzzle(puzzle('0Jalw', '8/ppq1r1k1/2nR2pp/3Q1p2/2B5/1Pp3P1/P4P1P/6K1 b - - 3 33', 'e7e1 g1g2 e1e8 d6d7 c7d7 d5d7'))).toBe('forced');
    expect(MIN_CHOICE).toBe(6);
  });

  it('a later move that is the only legal one is forced', () => {
    // 21 first moves to choose from, then a king with one square.
    expect(thinPuzzle(puzzle('5BY6k', '6k1/6r1/pp1p1p2/2pP3N/2P1r3/1P2pqP1/P1Q5/4K1R1 b - - 7 44', 'g7g4 g1f1 f3f1 e1f1 e3e2 f1e1'))).toBe('forced');
  });

  it('taking back on the square the opponent just took on is a recapture', () => {
    expect(thinPuzzle(puzzle('0Svc3', '2R2r1k/6p1/p6p/1p1r4/8/4QP2/P2q1P1P/2R3K1 b - - 1 26', 'f8c8 c1c8 d5d8 e3d2'))).toBe('recapture');
  });

  it('a move found among 35, answering a move that took nothing, is a puzzle', () => {
    expect(thinPuzzle(puzzle('07CmO', '3q1rk1/pp2bppp/2rp1n2/1N2n3/2P2B2/1P3PP1/P5BP/R2Q1RK1 w - - 1 16', 'b5a7 d8b6 g1h1 b6a7'))).toBeNull();
  });

  it('a puzzle that cannot be read is left to the pack check', () => {
    expect(thinPuzzle(puzzle('empty', '', ''))).toBeNull();
  });

  it('in the shipped pack: 579 forced, 387 a recapture, 7,253 left to ask', () => {
    const pack = JSON.parse(readFileSync('public/packs/lichess-core.json', 'utf8')) as Puzzle[];
    const n = { forced: 0, recapture: 0, asked: 0 };
    for (const p of pack) n[thinPuzzle(p) ?? 'asked']++;
    expect(n).toEqual({ forced: 579, recapture: 387, asked: 7253 });
  });
});
