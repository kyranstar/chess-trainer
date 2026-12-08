import { describe, expect, it } from 'vitest';
import { applyUci, fenOf, positionFromFen } from '../chess/rules';
import { distanceKpk, evaluateMove, fastestWin, HOLD_MOVES, keepingMoves, KPK_DRILLS, opponentReply, outcomeAfter, probeKpk, repetitionAfter, repetitionKey, seenWith, WIN_MOVE_CAP, winningMovesWith } from './kpk';

const D15 = '8/4k3/8/5K2/4P3/8/8/8 w - - 0 1'; // Lasker, Diagram 15

describe('KPK table probe', () => {
  it('agrees with the theory tested on the Mac side', () => {
    expect(probeKpk(D15)).toBe('win');
    expect(probeKpk('8/4k3/4P3/4K3/8/8/8/8 b - - 0 1')).toBe('draw');
    expect(probeKpk('k7/8/K7/P7/8/8/8/8 w - - 0 1')).toBe('draw'); // rook pawn
    expect(probeKpk('8/8/8/8/P6k/8/8/K7 w - - 0 1')).toBe('win'); // outside the square
    expect(probeKpk('7k/8/7K/7P/8/8/8/8 w - - 0 1')).toBe('draw'); // mirrored file
  });

  it('works when Black has the pawn (colours and ranks flipped)', () => {
    expect(probeKpk('8/8/8/4p3/5k2/8/4K3/8 b - - 0 1')).toBe('win'); // D15 upside down
    expect(probeKpk('8/8/8/8/4k3/4p3/4K3/8 w - - 0 1')).toBe('draw');
  });

  it('returns null for anything that is not king and pawn against king', () => {
    expect(probeKpk('8/8/8/8/8/8/k7/2K1Q3 w - - 0 1')).toBeNull();
    expect(probeKpk('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBeNull();
  });
});

describe('result-keeping moves', () => {
  it('finds the single winning move in Lasker’s position', () => {
    expect(keepingMoves(D15)).toEqual(['f5e5']);
    expect(evaluateMove(D15, 'f5e5')).toMatchObject({ kept: true });
    expect(evaluateMove(D15, 'e4e5')).toMatchObject({ kept: false, keeping: ['f5e5'] });
  });

  it('finds the single drawing move for the defender', () => {
    expect(keepingMoves('8/4k3/4P3/4K3/8/8/8/8 b - - 0 1')).toEqual(['e7e8']);
  });

  it('counts a safe promotion as keeping the win and an unsafe one as not', () => {
    expect(keepingMoves('8/1P6/1K6/8/8/8/8/k7 w - - 0 1')).toContain('b7b8q');
    // Black king next to the queening square and the pawn unsupported: promoting loses the queen.
    expect(evaluateMove('8/1Pk5/8/8/8/8/8/K7 w - - 0 1', 'b7b8q').kept).toBe(false);
  });

  it('promoting to a bishop or knight throws the win away (insufficient material), a rook keeps it', () => {
    const fen = '7k/P7/2K5/8/8/8/8/8 w - - 0 1';
    expect(evaluateMove(fen, 'a7a8q')).toMatchObject({ kept: true, result: 'win' });
    expect(evaluateMove(fen, 'a7a8r')).toMatchObject({ kept: true, result: 'win' });
    expect(evaluateMove(fen, 'a7a8b')).toMatchObject({ kept: false, result: 'draw' });
    expect(evaluateMove(fen, 'a7a8n')).toMatchObject({ kept: false, result: 'draw' });
    expect(keepingMoves(fen)).toContain('a7a8q');
    expect(keepingMoves(fen).some((u) => u.endsWith('b') || u.endsWith('n'))).toBe(false);
  });

  it('a queen promotion that stalemates is a draw, and the rook promotion is then the keeping move', () => {
    // Black Ka6, White Kb4 and a pawn on b7: b8=Q leaves Black no move and no check.
    const fen = '8/1P6/k7/8/1K6/8/8/8 w - - 0 1';
    expect(evaluateMove(fen, 'b7b8q')).toMatchObject({ kept: false, result: 'draw' });
    expect(evaluateMove(fen, 'b7b8r')).toMatchObject({ kept: true, result: 'win' });
    expect(keepingMoves(fen)).toContain('b7b8r');
    expect(keepingMoves(fen)).not.toContain('b7b8q');
  });

  it('every shipped drill start has exactly one keeping move for the side to move', () => {
    expect(KPK_DRILLS.win.length).toBeGreaterThanOrEqual(100);
    expect(KPK_DRILLS.hold.length).toBeGreaterThanOrEqual(100);
    for (const fen of KPK_DRILLS.win) expect(keepingMoves(fen), fen).toHaveLength(1);
    for (const fen of KPK_DRILLS.hold) expect(keepingMoves(fen), fen).toHaveLength(1);
    for (const fen of KPK_DRILLS.win) expect(probeKpk(fen)).toBe('win');
    for (const fen of KPK_DRILLS.hold) expect(probeKpk(fen)).toBe('draw');
  });
});

describe('play-out against best defence', () => {
  function play(start: string, goal: 'win' | 'hold') {
    let fen = start;
    let learnerMoves = 0;
    for (let i = 0; i < 80; i++) {
      const keep = keepingMoves(fen);
      expect(keep.length, fen).toBeGreaterThan(0);
      // The learner plays the fastest win when winning, otherwise the first move that keeps the draw.
      const pick = goal === 'win' ? fastestWin(fen)! : keep[0]!;
      fen = fenOf(applyUci(positionFromFen(fen), pick));
      learnerMoves++;
      const o = outcomeAfter(fen, goal, learnerMoves);
      if (o) return { outcome: o, learnerMoves };
      fen = fenOf(applyUci(positionFromFen(fen), opponentReply(fen, goal)));
      const o2 = outcomeAfter(fen, goal, learnerMoves);
      if (o2) return { outcome: o2, learnerMoves };
    }
    throw new Error(`no result from ${start}`);
  }

  it('a learner who always keeps the win promotes safely from every sampled start', () => {
    for (const fen of KPK_DRILLS.win.slice(0, 40)) {
      const r = play(fen, 'win');
      expect(r.outcome, fen).toBe('promoted');
      expect(r.learnerMoves).toBeLessThan(WIN_MOVE_CAP);
    }
  });

  it('a learner who always keeps the draw holds from every sampled start', () => {
    for (const fen of KPK_DRILLS.hold.slice(0, 40)) {
      const r = play(fen, 'hold');
      expect(['held', 'pawn-captured', 'stalemate'], fen).toContain(r.outcome);
      expect(r.learnerMoves).toBeLessThanOrEqual(HOLD_MOVES);
    }
  });

  it('best play by both sides takes exactly the tabulated number of half-moves', () => {
    for (const start of [D15, ...KPK_DRILLS.win.slice(0, 15)]) {
      let fen = start;
      const d = distanceKpk(start)!;
      let plies = 0;
      while (distanceKpk(fen)) {
        const win = fastestWin(fen)!;
        fen = fenOf(applyUci(positionFromFen(fen), win));
        plies++;
        if (win.length === 5) break;
        fen = fenOf(applyUci(positionFromFen(fen), opponentReply(fen, 'win')));
        plies++;
      }
      expect(plies, start).toBe(d);
    }
  });

  it('the defender’s reply never lets the attacker off: the position stays won', () => {
    const after = fenOf(applyUci(positionFromFen(D15), 'f5e5'));
    const reply = opponentReply(after, 'win');
    expect(probeKpk(fenOf(applyUci(positionFromFen(after), reply)))).toBe('win');
  });

  it('the attacker’s reply keeps the pawn when it can and keeps testing the defender', () => {
    for (const start of KPK_DRILLS.hold.slice(0, 20)) {
      const after = fenOf(applyUci(positionFromFen(start), keepingMoves(start)[0]!));
      const next = fenOf(applyUci(positionFromFen(after), opponentReply(after, 'hold')));
      expect(probeKpk(next), start).toBe('draw'); // still king and pawn against king, still drawn
    }
  });
});

describe('audit regressions', () => {
  it('holding a draw never dead-ends: the attacker does not promote into a capture, and a non-KPK position is handled', () => {
    for (const start of ['8/8/8/1P2k3/2K5/8/8/8 b - - 0 1', '8/8/8/2P2k2/3K4/8/8/8 b - - 0 1']) {
      // Follow every draw-keeping line for a few moves; the play-out must always end or continue as K+P v K.
      const walk = (fen: string, depth: number): void => {
        if (depth === 0) return;
        for (const keep of keepingMoves(fen)) {
          const after = fenOf(applyUci(positionFromFen(fen), keep));
          if (outcomeAfter(after, 'hold', 1)) continue;
          const reply = opponentReply(after, 'hold');
          const next = fenOf(applyUci(positionFromFen(after), reply));
          if (outcomeAfter(next, 'hold', 1)) continue;
          expect(probeKpk(next), `${start} -> ${next}`).not.toBeNull();
          walk(next, depth - 1);
        }
      };
      walk(start, 6);
    }
    // A position with a queen on the board is not this ending: no crash, nothing "kept".
    expect(evaluateMove('1Q6/2k5/8/8/2K5/8/8/8 b - - 0 1', 'c7b8')).toMatchObject({ kept: false });
  });
});

describe('a position on the board a third time is a draw (owner’s flags of 5 December)', () => {
  /**
   * The drill's logic for the side with the pawn (src/ui/Kpk.tsx): each move is judged by the
   * table and then by the positions already played, and the defender answers with `seen`.
   * Returns where it ended, or null if every move was played.
   */
  function playWin(start: string, moves: string[]) {
    let fen = start;
    let seen: Map<string, number> = new Map([[repetitionKey(start), 1]]);
    const replies: string[] = [];
    for (const [i, uci] of moves.entries()) {
      if (!evaluateMove(fen, uci).kept) return { at: i, why: 'table' as const, fen, keeping: [] as string[], replies };
      const why = repetitionAfter(fen, uci, seen);
      if (why) return { at: i, why, fen, keeping: winningMovesWith(fen, seen), replies };
      const after = fenOf(applyUci(positionFromFen(fen), uci));
      seen = seenWith(seen, after);
      const reply = opponentReply(after, 'win', seen);
      replies.push(reply);
      fen = fenOf(applyUci(positionFromFen(after), reply));
      seen = seenWith(seen, fen);
    }
    return null;
  }

  it('counts positions without the move counters', () => {
    expect(repetitionKey('8/8/8/2k5/8/3K4/3P4/8 w - - 46 24')).toBe(repetitionKey('8/8/8/2k5/8/3K4/3P4/8 w - - 0 1'));
    expect(repetitionKey('8/8/8/2k5/8/3K4/3P4/8 w - - 0 1')).not.toBe(repetitionKey('8/8/8/2k5/8/3K4/3P4/8 b - - 0 1'));
  });

  it('ends the first flagged play-out at the move that let Black repeat, not twenty moves later', () => {
    // Played on 5 December: Kc3 and Kd3 in turn against Kd5 and Kc5 for 49 half-moves, every
    // move "keeping the win" by the table, the screen still saying "Best play needs 12 moves".
    const start = '8/8/8/8/8/5k2/3P4/3K4 w - - 0 1';
    const his = ['d1c2', 'c2c3', 'c3d3', 'd3c3', 'c3d3', 'd3c3', 'c3d3', 'd3c3', 'c3d3', 'd3c3'];
    const end = playWin(start, his)!;
    // The defender answers as it did on his phone until the position can be repeated.
    expect(end.replies).toEqual(['f3e4', 'e4d5', 'd5c5', 'c5d5', 'd5c5']);
    expect(end).toMatchObject({ at: 5, why: 'reply', fen: '8/8/8/2k5/8/3K4/3P4/8 w - - 10 6' });
    // Only Ke4 kept the win: after Ke3 Kd5 the one winning move is Kd3, a third time.
    expect(end.keeping).toEqual(['d3e4']);
    expect(keepingMoves(end.fen)).toEqual(['d3c3', 'd3e3', 'd3e4']);
  });

  it('ends the second flagged play-out at the move after which every winning move repeats', () => {
    // Played on 5 December: Kd4 and Kc4 in turn against Kd6 and Kc6, then d4 (the screen said
    // only "d4 lets the win go", 13 moves in). From Kc4 against Kd6 the only winning move is
    // Kd4, so going back to c4 a second time already gave the win away.
    const start = '8/8/8/8/8/1k1P4/8/2K5 w - - 0 1';
    const his = ['c1d2', 'd2e3', 'e3e4', 'e4d4', 'd4c4', 'c4d4', 'd4c4', 'c4d4', 'd4c4', 'c4d4', 'd4c4', 'c4d4', 'd4c4', 'd3d4'];
    const end = playWin(start, his)!;
    expect(end.replies).toEqual(['b3b4', 'b4c5', 'c5d6', 'd6c6', 'c6d6', 'd6c6']);
    expect(end).toMatchObject({ at: 6, why: 'reply', fen: '8/8/2k5/8/3K4/3P4/8/8 w - - 12 7' });
    // Only Ke5 kept the win: after Ke4 Kd6 the one winning move is Kd4, a third time.
    expect(end.keeping).toEqual(['d4e5']);
    // Without the moves before it the table alone would let it go on.
    expect(repetitionAfter(end.fen, 'd4c4', new Map())).toBeNull();
  });

  it('a move that puts a position on the board a third time is named as the one', () => {
    const fen = '8/8/8/2k5/8/3K4/3P4/8 w - - 0 1';
    const after = '8/8/8/2k5/8/2K5/3P4/8 b - - 1 1';
    const seen = new Map([[repetitionKey(fen), 1], [repetitionKey(after), 2]]);
    expect(repetitionAfter(fen, 'd3c3', seen)).toBe('move');
    expect(winningMovesWith(fen, seen)).not.toContain('d3c3');
    expect(fastestWin(fen, seen)).not.toBe('d3c3');
  });

  it('the fastest win never repeats a position, so best play is never stopped', () => {
    for (const start of KPK_DRILLS.win.slice(0, 25)) {
      let fen = start;
      let seen: Map<string, number> = new Map([[repetitionKey(start), 1]]);
      while (distanceKpk(fen)) {
        const win = fastestWin(fen, seen)!;
        expect(win, fen).toBe(fastestWin(fen));
        expect(repetitionAfter(fen, win, seen), fen).toBeNull();
        fen = fenOf(applyUci(positionFromFen(fen), win));
        seen = seenWith(seen, fen);
        if (win.length === 5) break;
        fen = fenOf(applyUci(positionFromFen(fen), opponentReply(fen, 'win', seen)));
        seen = seenWith(seen, fen);
      }
    }
  });

  it('the defender repeats a third time when it can; the attacker does not while it has another move', () => {
    // Black to move after Kd3 (the first flagged play-out): Kc5 would be its third time.
    const after = '8/8/8/3k4/8/3K4/3P4/8 b - - 0 1';
    const third = '8/8/8/2k5/8/3K4/3P4/8 w - - 0 1';
    const seen = new Map([[repetitionKey(after), 1], [repetitionKey(third), 2]]);
    expect(opponentReply(after, 'win', seen)).toBe('d5c5');
    // Holding: the attacker avoids a move that would repeat a third time.
    const hold = '8/8/3k4/8/2K5/3P4/8/8 b - - 0 1';
    const afterHold = fenOf(applyUci(positionFromFen(hold), keepingMoves(hold)[0]!));
    const usual = opponentReply(afterHold, 'hold');
    const repeated = fenOf(applyUci(positionFromFen(afterHold), usual));
    expect(opponentReply(afterHold, 'hold', new Map([[repetitionKey(repeated), 2]]))).not.toBe(usual);
  });
});
