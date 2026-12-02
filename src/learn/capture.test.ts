import { describe, expect, it } from 'vitest';
import { applyUci, isCheck, legalDests, positionFromFen } from '../chess/rules';
import { LESSONS } from '../content';
import { captureFacts, missOf, WORTH, wonLine } from './capture';

const lesson = LESSONS.find((l) => l.id === 'first-capture-unprotected')!;
const steps = lesson.byHand!;
const allMoves = (fen: string) => [...legalDests(positionFromFen(fen))].flatMap(([from, tos]) => tos.map((to) => `${from}${to}`));

describe('what a capture wins, said from the position (ADR-080)', () => {
  it('names the piece taken and every piece that can take back, the cheapest first', () => {
    // Rook takes rook on a1: the bishop and the other rook can both take back.
    const f = captureFacts('2b2rk1/1p2n1pp/5p2/4p3/2P1P3/3B4/rBP3PP/R4RK1 b - - 1 19', 'a2a1');
    expect(f).toMatchObject({ mover: 'black', by: 'rook', square: 'a1', taken: 'rook' });
    expect(f.back).toEqual([{ uci: 'b2a1', role: 'bishop' }, { uci: 'f1a1', role: 'rook' }]);
    // A move that takes nothing.
    expect(captureFacts('8/3N4/1b1k3p/8/pp6/5P2/P5P1/5K2 w - - 2 62', 'f1e2')).toMatchObject({ taken: null, back: [] });
    // A pawn taken in passing counts as a pawn taken.
    expect(captureFacts('k7/8/8/3pP3/8/8/8/7K w - d6 0 1', 'e5d6').taken).toBe('pawn');
    // A pinned piece cannot take back: only legal moves count.
    expect(captureFacts('4k3/4b3/8/6n1/8/8/8/2B1R1K1 w - - 0 1', 'c1g5').back).toEqual([]);
    expect(captureFacts('4k3/4b3/8/6n1/8/8/8/2B3K1 w - - 0 1', 'c1g5').back).toEqual([{ uci: 'e7g5', role: 'bishop' }]);
  });

  it('the sentence after the move asked for is true of the position', () => {
    expect(wonLine('r5k1/pp3p1p/2p1pn2/2P2p2/3b4/P3BPP1/1P5P/3B1K1R w - - 1 25', 'e3d4')).toBe('No black piece can take back on d4. White has won a bishop.');
    expect(wonLine('2b2rk1/1p2n1pp/5p2/4p3/2P1P3/3B4/rBP3PP/R4RK1 b - - 1 19', 'a2b2')).toBe('No white piece can take back on b2. Black has won a bishop.');
    // It refuses to say it of a capture that can be taken back, or of a move that takes nothing.
    expect(() => wonLine('2b2rk1/1p2n1pp/5p2/4p3/2P1P3/3B4/rBP3PP/R4RK1 b - - 1 19', 'a2a1')).toThrow();
    expect(() => wonLine('8/3N4/1b1k3p/8/pp6/5P2/P5P1/5K2 w - - 2 62', 'f1e2')).toThrow();
  });

  it('another move is answered by what happens on the board', () => {
    const traded = missOf('2b2rk1/1p2n1pp/5p2/4p3/2P1P3/3B4/rBP3PP/R4RK1 b - - 1 19', 'a2a1');
    expect(traded.text).toBe('The bishop takes back. A rook for a rook: nothing is won. Another white piece is unprotected.');
    expect(traded.reply).toBe('b2a1');
    expect(traded.fen.startsWith('2b2rk1/1p2n1pp/5p2/4p3/2P1P3/3B4/2P3PP/B4RK1 b')).toBe(true);
    const quiet = missOf('8/3N4/1b1k3p/8/pp6/5P2/P5P1/5K2 w - - 2 62', 'f1e2');
    expect(quiet).toMatchObject({ text: 'That move takes nothing. One black piece is unprotected.', reply: null });
    // A piece given for a cheaper one that is taken back: said as the count it is.
    expect(missOf('6k1/5ppp/8/3n4/8/1p6/8/1R4K1 w - - 0 1', 'b1b3').text).toBe('That wins a pawn. A piece worth more can be taken for nothing.');
    expect(missOf('6k1/2p2ppp/1n6/8/8/8/1R6/6K1 w - - 0 1', 'b2b6').text).toBe('The pawn takes back. A rook for a knight: White has lost material. Another black piece is unprotected.');
  });
});

describe('the six positions of the first lesson to solve', () => {
  it('is the first lesson of "Hanging pieces", with the book’s chapter second', () => {
    expect(steps).toHaveLength(6);
    expect(steps.every((s) => s.capture && s.puzzle && s.accept !== 'any' && s.accept.length === 1)).toBe(true);
    expect(new Set(steps.map((s) => s.puzzle)).size).toBe(6);
  });

  it('each holds to the criteria: one piece to take, nothing takes back, nothing loud before or after, material level before', () => {
    const material = (fen: string, color: 'white' | 'black') => {
      const pos = positionFromFen(fen);
      let n = 0;
      for (const sq of pos.board[color]) { const r = pos.board.get(sq)!.role; if (r !== 'king') n += WORTH[r]; }
      return n;
    };
    steps.forEach((s, i) => {
      const where = `step ${i + 1}`;
      const uci = (s.accept as string[])[0]!;
      const pos = positionFromFen(s.fen);
      const them = pos.turn === 'white' ? 'black' : 'white';
      expect(isCheck(pos), where).toBe(false);
      const f = captureFacts(s.fen, uci);
      expect(f.taken, where).not.toBeNull();
      expect(f.taken, where).not.toBe('pawn');
      expect(f.back, where).toEqual([]);
      expect(Math.abs(material(s.fen, 'white') - material(s.fen, 'black')), where).toBeLessThanOrEqual(1);
      // Afterwards the other side has no check and no capture of a piece.
      const after = positionFromFen(f.after);
      expect(isCheck(after), where).toBe(false);
      for (const reply of allMoves(f.after)) {
        const r = captureFacts(f.after, reply);
        expect(r.taken === null || r.taken === 'pawn', `${where} reply ${reply}`).toBe(true);
        expect(isCheck(applyUci(after, reply)), `${where} reply ${reply}`).toBe(false);
      }
      // No other move wins material by the count: every other capture is taken back by something worth no more than what was given, or takes a pawn at most.
      for (const m of allMoves(s.fen)) {
        if (m === uci) continue;
        const o = captureFacts(s.fen, m);
        if (!o.taken) continue;
        expect(o.back.length > 0 && WORTH[o.by] >= WORTH[o.taken], `${where} other capture ${m}`).toBe(true);
        expect(() => missOf(s.fen, m)).not.toThrow();
      }
      // What the step says is what the board holds.
      const role = f.taken!;
      const said = `${s.say.join(' ')} ${s.task}`;
      if (i > 0) expect(s.task, where).toBe(`${pos.turn === 'white' ? 'White' : 'Black'} to move.`);
      for (const other of ['bishop', 'knight', 'rook', 'queen']) if (other !== role && other !== f.by) expect(said.toLowerCase(), where).not.toContain(other);
      if (/unprotected (bishop|knight|rook|queen)/.test(said)) expect(said, where).toContain(`unprotected ${role}`);
      if (/One (white|black) piece/.test(said)) expect(said, where).toContain(`One ${them} piece is unprotected`);
      for (const ring of s.rings ?? []) expect(ring, where).toBe(f.square);
      expect(wonLine(s.fen, uci), where).toContain(`has won a ${role}`);
    });
  });

  it('the first names the pieces, the fifth has a second capture that is taken back, the last says only to win material', () => {
    expect(steps[0]!.say[0]).toBe('The black bishop on b6 is unprotected: if it is taken, no black piece can take back.');
    expect(steps[0]!.task).toBe('Take the bishop with the knight.');
    expect(captureFacts(steps[0]!.fen, 'd7b6')).toMatchObject({ by: 'knight', taken: 'bishop', square: 'b6' });
    const fifth = steps[4]!;
    const others = allMoves(fifth.fen).map((m) => captureFacts(fifth.fen, m)).filter((f) => f.taken && f.taken !== 'pawn');
    expect(others).toHaveLength(2);
    expect(fifth.say[0]).toBe('Two white pieces can be captured. One of them is unprotected.');
    expect(steps[5]!.say[0]).toBe('Find a move that wins material.');
  });
});
