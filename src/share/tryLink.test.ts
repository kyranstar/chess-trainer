import { describe, expect, it } from 'vitest';
import { MAX_MOVES, readTry, tryFromHash, tryHref, tryPath } from './tryLink';

// A real pack puzzle: the mate in three rated 1605 from the owner's Dec 8 day.
const P = { id: 'aEJz4', fen: '5r1k/p1R3pp/4Q3/3pP3/P4n2/1P6/5qPP/6RK w - - 3 36', moves: 'e6e7 f2g1 h1g1 f4e2 g1h1 f8f1' };

describe('find-the-move links', () => {
  it('writes the position and the line into the route', () => {
    expect(tryPath(P)).toBe('try/aEJz4/5r1k-p1R3pp-4Q3-3pP3-P4n2-1P6-5qPP-6RK_w_-_-/e6e7.f2g1.h1g1.f4e2.g1h1.f8f1');
    expect(tryHref(P, 'https://example.org/chess-trainer/')).toBe(`https://example.org/chess-trainer/#/${tryPath(P)}`);
    expect(tryHref(P, 'https://example.org/app/#/today')).toBe(`https://example.org/app/#/${tryPath(P)}`);
  });

  it('reads back the same puzzle, without the move counters', () => {
    const back = readTry(tryPath(P).split('/'));
    expect(back).toMatchObject({ id: 'aEJz4', fen: '5r1k/p1R3pp/4Q3/3pP3/P4n2/1P6/5qPP/6RK w - - 0 1', moves: P.moves });
    expect(tryFromHash(`#/${tryPath(P)}`)?.id).toBe('aEJz4');
    expect(tryFromHash(`#${tryPath(P)}`)?.id).toBe('aEJz4');
  });

  it('keeps castling and en passant rights', () => {
    const p = { id: 'x1', fen: 'r3k2r/8/8/3pP3/8/8/8/R3K2R w KQkq d6 0 1', moves: 'e5d6 e8g8 a1a8 f8a8' };
    expect(readTry(tryPath(p).split('/'))?.fen).toBe('r3k2r/8/8/3pP3/8/8/8/R3K2R w KQkq d6 0 1');
  });

  it('turns down a line that ends on the reply, which could never be solved', () => {
    expect(readTry(tryPath({ ...P, moves: 'e6e7 f2g1 h1g1' }).split('/'))).toBeNull();
  });

  it('turns down an illegal move anywhere in the line', () => {
    expect(readTry(tryPath({ ...P, moves: 'e6e7 f2g1 h1g1 f4e2 g1h2 f8f1' }).split('/'))).toBeNull();
    expect(readTry(tryPath({ ...P, moves: 'e6e7 e6e8' }).split('/'))).toBeNull();
  });

  it('turns down broken positions, names and shapes', () => {
    expect(readTry(tryPath({ ...P, fen: '5r1k/p1R3pp/4Q3/3pP3/P4n2/1P6/5qPP/6R1 w - - 0 1' }).split('/'))).toBeNull(); // no white king
    expect(readTry(tryPath({ ...P, id: 'a/b' }).split('/'))).toBeNull();
    expect(readTry(['try', 'aEJz4', 'garbage', 'e6e7.f2g1'])).toBeNull();
    expect(readTry(['try', 'aEJz4', '8-8-8-8-8-8-8-8_w_-_-', 'e6e7.f2g1'])).toBeNull();
    expect(readTry(['try', 'aEJz4'])).toBeNull();
    expect(readTry(['today'])).toBeNull();
    expect(readTry(['try', 'aEJz4', tryPath(P).split('/')[2]!, 'e6e7'])).toBeNull(); // no move for the solver
    expect(tryFromHash('#/try/%E0%A4%A/x/y')).toBeNull();
    expect(tryFromHash('')).toBeNull();
  });

  it('turns down a line longer than the limit', () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const moves = Array.from({ length: MAX_MOVES + 1 }, (_, i) => shuffle[i % 4]).join(' ');
    const start = { id: 'long', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves };
    expect(readTry(tryPath(start).split('/'))).toBeNull();
    expect(readTry(tryPath({ ...start, moves: moves.split(' ').slice(0, MAX_MOVES).join(' ') }).split('/'))?.id).toBe('long');
  });
});
