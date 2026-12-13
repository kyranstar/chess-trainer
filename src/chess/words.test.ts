import { describe, expect, it } from 'vitest';
import { fenAfter } from './rules';
import { moveInWords, typedMove } from './words';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('a move in words (ADR-098)', () => {
  it('names the piece and both squares', () => {
    expect(moveInWords(fenAfter(START, ['g1f3']), 'g1f3')).toBe('knight g1 to f3');
    expect(moveInWords(fenAfter(START, ['e2e4']), 'e2e4')).toBe('pawn e2 to e4');
  });
  it('says check and castling', () => {
    const scholar = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'];
    expect(moveInWords(fenAfter(START, scholar), 'h5f7')).toBe('queen h5 to f7, check');
    const castle = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'e1g1'];
    expect(moveInWords(fenAfter(START, castle), 'e1g1')).toBe('castles short');
  });
  it('says a promotion', () => {
    const fen = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1';
    expect(moveInWords(fenAfter(fen, ['e7e8q']), 'e7e8q')).toBe('pawn e7 to e8, promotes to queen');
  });
});

describe('a move typed as text (ADR-098)', () => {
  it('takes SAN, with or without a capital, and UCI', () => {
    expect(typedMove(START, 'Nf3')).toBe('g1f3');
    expect(typedMove(START, 'nf3')).toBe('g1f3');
    expect(typedMove(START, 'e4')).toBe('e2e4');
    expect(typedMove(START, 'e2e4')).toBe('e2e4');
    expect(typedMove(START, ' E2E4 ')).toBe('e2e4');
  });
  it('takes castling with zeros or letters, captures, and promotions', () => {
    const fen = fenAfter(START, ['e2e4', 'd7d5', 'g1f3', 'b8c6', 'f1c4', 'g8f6']);
    expect(typedMove(fen, '0-0')).toBe('e1g1');
    expect(typedMove(fen, 'O-O')).toBe('e1g1');
    expect(typedMove(fen, 'exd5')).toBe('e4d5');
    expect(typedMove(fen, 'Bxd5+')).toBe('c4d5');
    const promo = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1';
    expect(typedMove(promo, 'e8=Q')).toBe('e7e8q');
    expect(typedMove(promo, 'e8q')).toBe('e7e8q');
    expect(typedMove(promo, 'e7e8n')).toBe('e7e8n');
  });
  it('is null for a move that is not legal or not a move', () => {
    expect(typedMove(START, 'e5')).toBeNull();
    expect(typedMove(START, 'Ke2')).toBeNull();
    expect(typedMove(START, 'hello')).toBeNull();
    expect(typedMove(START, '')).toBeNull();
  });
});
