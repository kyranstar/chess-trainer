import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyUci, fenOf, isCheckmate, legalDests, positionFromFen } from '../chess/rules';
import type { Puzzle } from '../puzzles/types';
import { positionInWords } from './Tour';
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

describe('the position in words, for someone who cannot see the board', () => {
  it('names every piece and its square, kings first', () => {
    expect(positionInWords(TOUR_POSITION.fen)).toBe('White: king g2, queen e2, pawn a2, pawn b2, pawn c2, pawn d3, pawn g4, pawn h4. Black: king g8, queen c7, pawn a7, pawn b6, pawn c5, pawn d4, pawn g7, pawn h7.');
  });
  it('reads the starting position: sixteen pieces a side', () => {
    const words = positionInWords('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    const [white, black] = words.split('. Black: ');
    expect(white!.split(', ')).toHaveLength(16);
    expect(black!.split(', ')).toHaveLength(16);
    expect(words).toContain('rook a1');
    expect(words).toContain('knight g8');
  });
});
