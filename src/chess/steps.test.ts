import { describe, expect, it } from 'vitest';
import { fenAfter } from './rules';
import { checksAndCaptures, namePieces, whatMoveChanged } from './steps';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const play = (moves: string[]) => fenAfter(START, moves);

describe('what a move changed (ADR-071)', () => {
  it('a piece attacked by something worth less, or an unprotected one, is an attack; a protected pawn eyed by a bishop is not', () => {
    // 1.e4 e5 2.Nf3: the knight attacks the pawn on e5, which nothing protects.
    const c = whatMoveChanged(play(['e2e4', 'e7e5']), 'g1f3');
    expect(c.san).toBe('Nf3');
    expect(c.mover).toBe('white');
    expect(c.attacks).toEqual([{ square: 'e5', role: 'pawn', from: 'f3' }]);
    // 2...Nc6 3.Bc4: the bishop looks at f7, which the king protects. Nothing to name.
    expect(whatMoveChanged(play(['e2e4', 'e7e5', 'g1f3', 'b8c6']), 'f1c4').attacks).toEqual([]);
    // 3.Bb5 looks at the knight on c6, protected and worth the same: not named either.
    expect(whatMoveChanged(play(['e2e4', 'e7e5', 'g1f3', 'b8c6']), 'f1b5').attacks).toEqual([]);
    // 1.e4 d5 2.exd5 Qxd5 3.Nc3: a knight attacks the queen, protected or not.
    expect(whatMoveChanged(play(['e2e4', 'd7d5', 'e4d5', 'd8d5']), 'b1c3').attacks).toEqual([{ square: 'd5', role: 'queen', from: 'c3' }]);
  });

  it('a check is an attack on the king, and an attack opened from behind the piece that moved is found', () => {
    // 1.e4 e5 2.Qh5 Ke7 3.Qxe5+: check, from the queen.
    const check = whatMoveChanged(play(['e2e4', 'e7e5', 'd1h5', 'e8e7']), 'h5e5');
    expect(check.attacks).toContainEqual({ square: 'e7', role: 'king', from: 'e5' });
    // A bishop behind a knight: the knight steps away and the bishop attacks the unprotected rook.
    const fen = '4k3/8/8/r7/8/2N5/3B4/4K3 w - - 0 1';
    const disc = whatMoveChanged(fen, 'c3d5');
    expect(disc.attacks).toEqual([{ square: 'a5', role: 'rook', from: 'd2' }]);
  });

  it('what the piece protected and no longer does is named only when nothing else protects it', () => {
    // Black's knight on f6 is all that protects the pawn on d5 and the pawn on h7 is protected by the rook.
    const fen = '4k2r/7p/5n2/3p4/8/8/8/4K3 b k - 0 1';
    const c = whatMoveChanged(fen, 'f6e4');
    expect(c.unguarded).toEqual([{ square: 'd5', role: 'pawn' }]);
    expect(namePieces(c.unguarded)).toBe('the pawn on d5');
    // Wherever the knight goes, the pawn is left; with another protector (a pawn on c6) nothing is named.
    expect(whatMoveChanged(fen, 'f6g8').unguarded).toEqual([{ square: 'd5', role: 'pawn' }]);
    expect(whatMoveChanged('4k2r/7p/2p2n2/3p4/8/8/8/4K3 b k - 0 1', 'f6e4').unguarded).toEqual([]);
  });

  it('castling and a quiet first move change nothing that is named', () => {
    expect(whatMoveChanged(START, 'e2e4')).toMatchObject({ attacks: [], unguarded: [] });
    const castle = whatMoveChanged(play(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5']), 'e1g1');
    expect(castle.san).toBe('O-O');
    expect(castle.attacks).toEqual([]);
    expect(castle.unguarded).toEqual([]);
  });
});

describe('checks and captures (ADR-071)', () => {
  it('the position of the mockup: three checks, one capture, and the capturing check is in both', () => {
    const fen = play(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5', 'd7d5', 'e4d5', 'f6d5', 'g5f7', 'e8f7']);
    const f = checksAndCaptures(fen);
    expect(f.checks.map((m) => m.san)).toEqual(['Bxd5+', 'Qf3+', 'Qh5+']);
    expect(f.captures.map((m) => m.san)).toEqual(['Bxd5+']);
  });

  it('none at the start; castling is listed once; a promotion counts once', () => {
    expect(checksAndCaptures(START)).toEqual({ checks: [], captures: [] });
    // White can castle with check along the f-file; the king-to-rook spelling is not a second move.
    const castleCheck = checksAndCaptures('5k2/8/8/8/8/8/8/4K2R w K - 0 1');
    expect(castleCheck.checks.map((m) => m.san).filter((s) => s.startsWith('O-O'))).toEqual(['O-O+']);
    // A pawn that takes on the last rank: one capture, not four.
    const promo = checksAndCaptures('3r3k/4P3/8/8/8/8/8/4K3 w - - 0 1');
    expect(promo.captures.map((m) => m.san)).toEqual(['exd8=Q+']);
  });
});
