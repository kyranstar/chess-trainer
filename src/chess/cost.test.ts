import { describe, expect, it } from 'vitest';
import { costLine, costOf, passed } from './cost';

// The position the owner met on 2 December 2026: Black to move, and ...e6 shuts the bishop in.
const OWN = 'r3kb1r/pp2pppp/8/q1p1PbB1/4pP2/2P1P3/PP4PP/R2QKB1R b KQkq - 0 10';

describe('what a line costs, in pieces (ADR-081)', () => {
  it('the move that was played: the engine\'s line wins a bishop for White', () => {
    const cost = costOf(OWN, ['e7e6', 'g2g4', 'h7h6', 'g5h4', 'f8e7', 'h4e7', 'e8e7', 'g4f5', 'a8d8']);
    expect(cost).toMatchObject({ net: -3, mated: null, plies: 9 });
    expect(cost.lost).toEqual({ white: ['bishop'], black: ['bishop', 'bishop'] });
    expect(costLine(cost)).toBe('White wins a bishop.');
  });

  it('a move that holds, and an even trade', () => {
    expect(costLine(costOf(OWN, ['h7h6', 'g5h4']))).toBe('No piece is lost.');
    expect(costLine(costOf('4k3/8/8/3b4/8/8/8/3RK3 w - - 0 1', ['d1d5']))).toBe('White wins a bishop.');
    // Pawns for pawns: nothing to say.
    expect(costLine({ mated: null, net: 0, plies: 2, lost: { white: ['pawn'], black: ['pawn'] } })).toBe('No piece is lost.');
    expect(costLine(costOf('4k3/4b3/8/6n1/8/8/8/2B3K1 w - - 0 1', ['c1g5', 'e7g5']))).toBe('An even trade.');
  });

  it('a line that stops in the middle of an exchange is counted to before the capture that can be taken back', () => {
    // Bishop takes knight, and the bishop on e7 can take back: not yet a knight won.
    const cut = costOf('4k3/4b3/8/6n1/8/8/8/2B3K1 w - - 0 1', ['c1g5']);
    expect(cut).toMatchObject({ net: 0, plies: 0 });
    expect(costLine(cut)).toBe('No piece is lost.');
    // The same capture with the bishop pinned: nothing takes back, and the knight is won.
    expect(costLine(costOf('4k3/4b3/8/6n1/8/8/8/2B1R1K1 w - - 0 1', ['c1g5']))).toBe('White wins a knight.');
  });

  it('more than one piece, a piece for another, and mate', () => {
    expect(costLine({ mated: null, net: -2, plies: 4, lost: { white: ['knight'], black: ['rook'] } })).toBe('White wins a rook for a knight.');
    expect(costLine({ mated: null, net: 6, plies: 4, lost: { white: ['rook', 'pawn'], black: [] } })).toBe('Black wins a rook and a pawn.');
    const mate = costOf('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['a1a8']);
    expect(mate.mated).toBe('black');
    expect(costLine(mate)).toBe('White mates.');
  });

  it('an illegal move ends the count where it stands', () => {
    expect(costOf(OWN, ['h7h6', 'a1a8', 'g5h4'])).toMatchObject({ plies: 1, net: 0 });
  });

  it('the move passed to the other side, when that is a legal position', () => {
    expect(passed(OWN)).toBe('r3kb1r/pp2pppp/8/q1p1PbB1/4pP2/2P1P3/PP4PP/R2QKB1R w KQkq - 0 10');
    expect(passed('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1')).toBeNull();
    expect(passed('k7/8/8/3pP3/8/8/8/7K w - d6 0 1')).toBe('k7/8/8/3pP3/8/8/8/7K b - - 0 1');
  });
});
