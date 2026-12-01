import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyUci, fenOf, isCheckmate, legalDests, positionFromFen } from '../chess/rules';
import type { Puzzle } from '../puzzles/types';
import { TOUR_POSITION } from './tourPosition';

describe('the position of the tour', () => {
  const pack = JSON.parse(readFileSync('public/packs/lichess-core.json', 'utf8')) as Puzzle[];
  const puzzle = pack.find((p) => p.id === TOUR_POSITION.id);

  it('is the pack\'s puzzle of that id, after the opponent\'s move, and its answer is the pack\'s', () => {
    expect(puzzle).toBeDefined();
    const [setup, answer, ...rest] = puzzle!.moves.split(' ');
    expect(fenOf(applyUci(positionFromFen(puzzle!.fen), setup!))).toBe(TOUR_POSITION.fen);
    expect(answer).toBe(TOUR_POSITION.answer);
    expect(rest).toEqual([]);
  });

  it('has White to move with a real choice, and one move that mates', () => {
    const pos = positionFromFen(TOUR_POSITION.fen);
    expect(pos.turn).toBe('white');
    const moves = [...legalDests(pos)].flatMap(([from, tos]) => tos.map((to) => `${from}${to}`));
    expect(moves.length).toBeGreaterThanOrEqual(20);
    expect(moves.filter((m) => isCheckmate(applyUci(pos, m)))).toEqual([TOUR_POSITION.answer]);
  });
});
