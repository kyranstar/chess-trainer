/**
 * The lessons done on the board (ADR-079). Their words are the app's own, so nothing is taken
 * on trust: every position and every move asked for is legal, and every rule a step states is
 * held here against the rules library on that step's own position.
 */
import { parseSquare } from 'chessops/util';
import { describe, expect, it } from 'vitest';
import { applyUci, isCheck, isCheckmate, isLegalUci, legalDests, positionFromFen } from '../chess/rules';
import { CONCEPT_BY_ID, LESSON_BY_ID, LESSONS, SOURCE_BY_ID } from '../content';
import type { HandStep } from '../content/types';
import { handAnswer, judgeHand } from './byHand';

const hand = LESSONS.filter((l) => l.byHand);
const step = (lesson: string, n: number): HandStep => LESSON_BY_ID.get(lesson)!.byHand![n - 1]!;
const dests = (fen: string, from: string) => [...(legalDests(positionFromFen(fen)).get(from) ?? [])].sort();
const movers = (fen: string) => [...legalDests(positionFromFen(fen))].filter(([, to]) => to.length > 0).map(([from]) => from).sort();
const pieceOn = (fen: string, sq: string) => positionFromFen(fen).board.get(parseSquare(sq)!);
const FILES = 'abcdefgh';
const name = (f: number, r: number) => `${FILES[f]}${r + 1}`;
/** Squares reached along straight lines from a square, up to and including the first piece met (worked out here, not by the rules library). */
function rays(fen: string, from: string, dirs: [number, number][]): { free: string[]; firstHit: string[] } {
  const free: string[] = [];
  const firstHit: string[] = [];
  const f0 = FILES.indexOf(from[0]!);
  const r0 = Number(from[1]) - 1;
  for (const [df, dr] of dirs) {
    for (let f = f0 + df, r = r0 + dr; f >= 0 && f < 8 && r >= 0 && r < 8; f += df, r += dr) {
      if (pieceOn(fen, name(f, r))) { firstHit.push(name(f, r)); break; }
      free.push(name(f, r));
    }
  }
  return { free: free.sort(), firstHit: firstHit.sort() };
}
const STRAIGHT: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAGONAL: [number, number][] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const dark = (sq: string) => (FILES.indexOf(sq[0]!) + Number(sq[1])) % 2 === 1;

describe('lessons done on the board: every one of them', () => {
  it('there are three, the first lesson of each rules topic, written for the app and said to be', () => {
    const rules = hand.filter((l) => l.sourceId === 'chess-trainer-rules');
    expect(rules.map((l) => l.id).sort()).toEqual(['rules-check-mate-castling', 'rules-king-rook-bishop-queen', 'rules-knight-pawn']);
    // One more is done on the board: the first positions to solve (ADR-080), held to its own criteria in capture.test.ts.
    expect(hand.filter((l) => l.sourceId !== 'chess-trainer-rules').map((l) => l.id)).toEqual(['first-capture-unprotected']);
    for (const l of hand) expect(SOURCE_BY_ID.get(l.sourceId)!.permission).toBe('user-authored');
    for (const l of rules) {
      expect(l.steps).toEqual([]);
      expect(SOURCE_BY_ID.get(l.sourceId)!.permission).toBe('user-authored');
      const concept = CONCEPT_BY_ID.get(l.conceptId)!;
      expect(concept.audience).toBe('new-to-chess');
      expect(concept.localLessons[0]).toBe(l.id);
      // The book's chapter on the same rules stays, as the topic's second lesson.
      expect(concept.localLessons[1]).toMatch(/^lasker-/);
    }
  });

  it('every position is legal, the learner is to move, and every move asked for can be made', () => {
    for (const l of hand) {
      l.byHand!.forEach((s, i) => {
        const where = `${l.id} step ${i + 1}`;
        const pos = positionFromFen(s.fen);
        expect(pos.turn, where).toBe(s.orientation);
        const asked = s.accept === 'any' ? [handAnswer(s)] : s.accept;
        expect(asked.length, where).toBeGreaterThan(0);
        for (const uci of asked) {
          expect(isLegalUci(pos, uci), `${where} ${uci}`).toBe(true);
          expect(judgeHand(s, uci).kind, `${where} ${uci}`).toBe('done');
        }
        // A marked square is where a move asked for ends.
        for (const m of s.marks ?? []) expect(asked.some((u) => u.slice(2, 4) === m), `${where} mark ${m}`).toBe(true);
        if (s.lastMove) expect(pieceOn(s.fen, s.lastMove.slice(2, 4)), where).toBeDefined();
      });
    }
  });

  it('a move asked for gives check or mate only where the step says so, and the learner starts in check only where the step is about check', () => {
    for (const l of hand) {
      l.byHand!.forEach((s, i) => {
        const where = `${l.id} step ${i + 1}`;
        const pos = positionFromFen(s.fen);
        expect(isCheck(pos), where).toBe(/gives check/.test(s.task));
        if (s.accept === 'any') return;
        for (const uci of s.accept) {
          const after = applyUci(pos, uci);
          expect(isCheckmate(after), `${where} ${uci}`).toBe(s.after === 'Checkmate.');
          expect(isCheck(after) && !isCheckmate(after), `${where} ${uci}`).toBe(s.after === 'Check.');
        }
      });
    }
  });

  it('where the task is to give check or checkmate, every move that does it is accepted', () => {
    for (const l of hand) {
      l.byHand!.forEach((s, i) => {
        if (s.accept === 'any' || (s.after !== 'Check.' && s.after !== 'Checkmate.')) return;
        const pos = positionFromFen(s.fen);
        for (const [from, tos] of legalDests(pos)) {
          for (const to of tos) {
            const after = applyUci(pos, `${from}${to}`);
            const does = s.after === 'Checkmate.' ? isCheckmate(after) : isCheck(after);
            if (does) expect(judgeHand(s, `${from}${to}`).kind, `${l.id} step ${i + 1} ${from}${to}`).toBe('done');
          }
        }
      });
    }
  });

  it('a legal move that was not asked for is said to be legal, and an illegal one is not accepted', () => {
    const rook = step('rules-king-rook-bishop-queen', 2);
    expect(judgeHand(rook, 'a1a2').kind).toBe('other');
    expect(judgeHand(rook, 'a1b2').kind).toBe('illegal');
    // Castling made by putting the king on its rook is the same move.
    expect(judgeHand(step('rules-check-mate-castling', 5), 'e1h1').kind).toBe('done');
  });

  it('a step is short: at most two sentences of rule and one line of task', () => {
    for (const l of hand) {
      for (const s of l.byHand!) {
        expect(s.say.length).toBeLessThanOrEqual(2);
        expect(s.say.join(' ').length).toBeLessThanOrEqual(280);
        expect(s.task.length).toBeLessThanOrEqual(72);
      }
    }
  });
});

describe('what each step says is what the rules library does', () => {
  const A = 'rules-king-rook-bishop-queen';
  const B = 'rules-knight-pawn';
  const C = 'rules-check-mate-castling';

  it('the king: one square in any direction', () => {
    expect(dests(step(A, 1).fen, 'd4')).toEqual(['c3', 'c4', 'c5', 'd3', 'd5', 'e3', 'e4', 'e5']);
  });

  it('the rook: straight lines, any number of squares, never over a piece, capturing what it meets', () => {
    for (const n of [2, 3, 4]) {
      const s = step(A, n);
      const r = rays(s.fen, 'a1', STRAIGHT);
      const enemy = r.firstHit.filter((sq) => pieceOn(s.fen, sq)!.color === 'black');
      expect(dests(s.fen, 'a1'), `step ${n}`).toEqual([...r.free, ...enemy].sort());
    }
    // Step 3: the king on a3 shuts the file; step 4: the capture takes the rook off the board.
    expect(dests(step(A, 3).fen, 'a1')).not.toContain('a4');
    const after = applyUci(positionFromFen(step(A, 4).fen), 'a1a6');
    expect(after.board.rook.size()).toBe(1);
  });

  it('the bishop: diagonals, any number of squares, always on one colour, capturing as it moves', () => {
    for (const n of [5, 6]) {
      const s = step(A, n);
      const r = rays(s.fen, 'c1', DIAGONAL);
      const enemy = r.firstHit.filter((sq) => pieceOn(s.fen, sq)!.color === 'black');
      const to = dests(s.fen, 'c1');
      expect(to, `step ${n}`).toEqual([...r.free, ...enemy].sort());
      for (const sq of to) expect(dark(sq)).toBe(dark('c1'));
    }
    expect(dests(step(A, 6).fen, 'c1')).toContain('f4');
  });

  it('the queen: the rook’s lines and the bishop’s', () => {
    const s = step(A, 7);
    const r = rays(s.fen, 'd1', [...STRAIGHT, ...DIAGONAL]);
    const enemy = r.firstHit.filter((sq) => pieceOn(s.fen, sq)!.color === 'black');
    expect(dests(s.fen, 'd1')).toEqual([...r.free, ...enemy].sort());
    expect(enemy.sort()).toEqual(['d7', 'h5']);
  });

  it('the knight: an L, over other pieces, capturing where it lands', () => {
    expect(dests(step(B, 1).fen, 'd4')).toEqual(['b3', 'b5', 'c2', 'c6', 'e2', 'e6', 'f3', 'f5']);
    // At the start of a game only knights and pawns can move: nothing else gets over the pawns.
    const start = step(B, 2).fen;
    for (const from of movers(start)) expect(['knight', 'pawn']).toContain(pieceOn(start, from)!.role);
    expect(movers(start).filter((sq) => pieceOn(start, sq)!.role === 'knight')).toEqual(['b1', 'g1']);
    expect(dests(step(B, 3).fen, 'e4')).toContain('f6');
  });

  it('the pawn: one square ahead, two from its first square, captures diagonally, is blocked from the front, and is exchanged on the last row', () => {
    expect(dests(step(B, 4).fen, 'e3')).toEqual(['e4']);
    expect(dests(step(B, 5).fen, 'e2')).toEqual(['e3', 'e4']);
    expect(dests(step(B, 6).fen, 'e4')).toEqual(['d5']);
    const last = positionFromFen(step(B, 7).fen);
    for (const piece of 'qrbn') expect(isLegalUci(last, `e7e8${piece}`)).toBe(true);
    expect(isLegalUci(last, 'e7e8')).toBe(false);
    expect(isLegalUci(last, 'e7e8k')).toBe(false);
  });

  it('check: the king must leave it, may not step onto an attacked square, and it can be met by a capture or a piece in between', () => {
    const one = step(C, 1).fen;
    expect(movers(one)).toEqual(['e1']);
    expect(dests(one, 'e1')).toEqual(['d1', 'd2', 'f1', 'f2']);
    const two = step(C, 2).fen;
    expect(dests(two, 'b5')).toEqual(['e2', 'e8']);
    expect(isCheck(applyUci(positionFromFen(two), 'b5e8'))).toBe(false);
  });

  it('castling: the king two squares, the rook to its other side, and none of it when a condition fails', () => {
    const s = step(C, 5);
    const after = applyUci(positionFromFen(s.fen), 'e1g1');
    expect(after.board.get(parseSquare('g1')!)).toMatchObject({ role: 'king', color: 'white' });
    expect(after.board.get(parseSquare('f1')!)).toMatchObject({ role: 'rook', color: 'white' });
    const no = (fen: string) => isLegalUci(positionFromFen(fen), 'e1g1');
    expect(no('4k3/8/8/8/8/8/5PPP/4K2R w - - 0 1'), 'king or rook has moved').toBe(false);
    expect(no('4k3/8/8/8/8/8/5PPP/4KB1R w K - 0 1'), 'a piece between').toBe(false);
    expect(no('4k3/8/8/8/8/8/4rPPP/4K2R w K - 0 1'), 'in check').toBe(false);
    expect(no('4k3/8/8/8/8/5r2/6PP/4K2R w K - 0 1'), 'crossing an attacked square').toBe(false);
    expect(no('4k3/8/8/8/8/6r1/5P1P/4K2R w K - 0 1'), 'landing on an attacked square').toBe(false);
  });

  it('en passant: the pawn that passed is taken, and only on the next move', () => {
    const s = step(C, 6);
    const after = applyUci(positionFromFen(s.fen), 'e5d6');
    expect(after.board.get(parseSquare('d5')!)).toBeUndefined();
    expect(after.board.get(parseSquare('d6')!)).toMatchObject({ role: 'pawn', color: 'white' });
    expect(isLegalUci(positionFromFen(s.fen.replace(' d6 ', ' - ')), 'e5d6')).toBe(false);
  });

  it('White moves first', () => {
    expect(positionFromFen(step(C, 7).fen).turn).toBe('white');
    expect(positionFromFen(step(C, 7).fen).fullmoves).toBe(1);
  });
});
