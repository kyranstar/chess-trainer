import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { DayCard } from './day';
import { boardSquares, cardShapes, pieceUrls, SIZE } from './image';

const card: DayCard = {
  date: '2026-12-08', right: 17, total: 25, streak: 3, hardest: { id: 'aEJz4', rating: 1605 },
  rows: [
    { part: 'review', marks: ['hit', 'hit', 'hit', 'hit'] },
    { part: 'practice', marks: ['hit', 'miss', 'miss', 'miss', 'hit', 'hit', 'miss', 'miss', 'hit', 'miss', 'help', 'hit'] },
  ],
};
// The Dec 8 puzzle as its solver (Black) saw it.
const FEN = '5r1k/p1R1Q1pp/8/3pP3/P4n2/1P6/5qPP/6RK b - - 4 36';
const texts = (s: ReturnType<typeof cardShapes>) => s.flatMap((x) => (x.t === 'text' ? [x.text] : []));

describe('the picture of the day', () => {
  it('turns the board round for the side that solved it', () => {
    const w = boardSquares(FEN, 'white');
    const b = boardSquares(FEN, 'black');
    // The white king on h1: bottom right from White's side, top left from Black's.
    expect(w.find((p) => p.key === 'king.white')).toEqual({ file: 7, rank: 7, key: 'king.white' });
    expect(b.find((p) => p.key === 'king.white')).toEqual({ file: 0, rank: 0, key: 'king.white' });
    expect(w).toHaveLength(17);
  });
  it('holds the date, the count, the run, the hardest solved, who moves and the address', () => {
    const s = cardShapes(card, { address: 'https://example.github.io/chess-trainer/', board: { fen: FEN, from: 'black' } });
    expect(texts(s)).toEqual(['Chess Trainer', 'Dec 8', '17 of 25', 'right first time · 3 days in a row', 'Review', 'Practice', 'Hardest solved · 1605', 'Black to move', 'example.github.io/chess-trainer']);
    expect(s.filter((x) => x.t === 'piece')).toHaveLength(17);
  });
  it('marks a miss with a dot and a hint with a ring, so the rows read without colour', () => {
    const s = cardShapes(card, { address: 'x', board: null });
    expect(s.filter((x) => x.t === 'dot')).toHaveLength(6);
    expect(s.filter((x) => x.t === 'ring')).toHaveLength(1);
    expect(s.filter((x) => x.t === 'piece')).toHaveLength(0);
  });
  it('keeps every shape on the picture and the rows clear of the board', () => {
    const s = cardShapes(card, { address: 'https://example.github.io/chess-trainer/', board: { fen: FEN, from: 'black' } });
    const boardLeft = Math.min(...s.flatMap((x) => (x.t === 'piece' ? [x.x] : [])));
    for (const x of s) {
      if (x.t === 'rect' || x.t === 'piece') {
        const w = x.t === 'rect' ? x.w : x.size;
        expect(x.x).toBeGreaterThanOrEqual(0);
        expect(x.x + w).toBeLessThanOrEqual(SIZE);
      }
    }
    const squares = s.filter((x) => x.t === 'rect' && x.r === 7);
    expect(squares).toHaveLength(16);
    for (const q of squares) if (q.t === 'rect') expect(q.x + q.w).toBeLessThan(boardLeft);
  });
  it('leaves the run of days out below two', () => {
    expect(texts(cardShapes({ ...card, streak: 1 }, { address: 'x', board: null }))).toContain('right first time');
  });
  it("finds all twelve pieces in the board's own stylesheet", () => {
    const css = readFileSync('node_modules/@lichess-org/chessground/assets/chessground.cburnett.css', 'utf8');
    const urls = pieceUrls(css);
    expect(urls.size).toBe(12);
    expect(urls.get('king.white')).toMatch(/^data:image\/svg\+xml;base64,/);
  });
});
