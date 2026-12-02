/**
 * What "Step by step" asks about a position (ADR-071), read from the board alone. Nothing here
 * says what to play or why: each answer is a fact about attacks and legal moves that anyone
 * could count, so the app can check a person's answer without an opinion of its own.
 *
 *  1. Their move: what it attacks, and what it stopped protecting.
 *  2. Your checks and captures.
 *  (3. Their reply to the move you choose: asked of the engine, not computed here.)
 */
import type { Role } from 'chessops/types';
import { makeSquare, parseSquare, parseUci } from 'chessops/util';
import { applyUci, type Color, legalDests, positionFromFen, sanOf, type Uci } from './rules';

const WORTH: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };
const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');

export interface Attacked {
  /** The square of the piece that is attacked. */
  square: string;
  role: Role;
  /** The square it is attacked from (the cheapest new attacker). */
  from: string;
}

export interface Unguarded {
  square: string;
  role: Role;
}

export interface MoveChange {
  /** The mover, and the move in notation, for saying it. */
  mover: Color;
  san: string;
  /**
   * Pieces of the other side that the move attacks and that were not attacked this way before
   * it: by the piece that moved, or by a piece behind it whose line the move opened. Counted
   * only when the piece is unprotected or worth more than what attacks it, and always when it
   * is the king (a check). A protected pawn eyed by a queen is not an answer anyone would give.
   */
  attacks: Attacked[];
  /**
   * The mover's own pieces that the piece that moved protected before and does not protect
   * now, and that nothing protects any more.
   */
  unguarded: Unguarded[];
}

/** What a move changed: `before` is the position it was played in. */
export function whatMoveChanged(before: string, uci: Uci): MoveChange {
  const pre = positionFromFen(before);
  const mover = pre.turn;
  const them = other(mover);
  const move = parseUci(uci);
  if (!move || !('from' in move)) throw new Error(`Not a board move: ${uci}`);
  const post = applyUci(pre, uci);
  // Where the piece that moved now stands (castling is written king-to-rook by some sources: the king's own square is found on the board).
  const landed = post.board.get(move.to)?.color === mover ? move.to : [...post.board[mover]].find((s) => !pre.board[mover].has(s)) ?? move.to;

  const attacks: Attacked[] = [];
  for (const sq of post.board[them]) {
    const piece = post.board.get(sq)!;
    const now = post.kingAttackers(sq, mover, post.board.occupied);
    const was = pre.kingAttackers(sq, mover, pre.board.occupied);
    // New attackers: the piece that moved, unless it attacked this square from where it stood; and any piece that did not attack it before.
    const fresh = [...now].filter((a) => (a === landed ? !was.has(move.from) : !was.has(a)));
    if (!fresh.length) continue;
    const cheapest = fresh.slice().sort((a, b) => WORTH[post.board.get(a)!.role] - WORTH[post.board.get(b)!.role])[0]!;
    const guarded = post.kingAttackers(sq, them, post.board.occupied).nonEmpty();
    if (piece.role === 'king' || !guarded || WORTH[post.board.get(cheapest)!.role] < WORTH[piece.role]) {
      attacks.push({ square: makeSquare(sq), role: piece.role, from: makeSquare(cheapest) });
    }
  }

  const unguarded: Unguarded[] = [];
  for (const sq of post.board[mover]) {
    if (sq === landed) continue;
    const piece = post.board.get(sq)!;
    if (piece.role === 'king' || !pre.board[mover].has(sq)) continue;
    const guardedBefore = pre.kingAttackers(sq, mover, pre.board.occupied).has(move.from);
    if (!guardedBefore) continue;
    if (post.kingAttackers(sq, mover, post.board.occupied).isEmpty()) unguarded.push({ square: makeSquare(sq), role: piece.role });
  }
  return { mover, san: sanOf(pre, uci), attacks, unguarded };
}

export interface Forcing {
  checks: { uci: Uci; san: string }[];
  captures: { uci: Uci; san: string }[];
}

/** Every legal check and every legal capture for the side to move. A capturing check is in both. */
export function checksAndCaptures(fen: string): Forcing {
  const pos = positionFromFen(fen);
  const checks: Forcing['checks'] = [];
  const captures: Forcing['captures'] = [];
  for (const [from, tos] of legalDests(pos)) {
    for (const to of tos) {
      // One entry per move: a promotion counts once, as the queen.
      const fromSq = parseSquare(from)!;
      const promo = pos.board.get(fromSq)?.role === 'pawn' && (to[1] === '8' || to[1] === '1') ? 'q' : '';
      const uci = `${from}${to}${promo}`;
      let san: string;
      try {
        san = sanOf(pos, uci);
      } catch {
        continue; // chessground lists castling twice (king to rook, king two squares); the form the rules reject is passed over
      }
      if (san.startsWith('O-O') && Math.abs(to.charCodeAt(0) - from.charCodeAt(0)) !== 2) continue;
      if (san.includes('+') || san.includes('#')) checks.push({ uci, san });
      if (san.includes('x')) captures.push({ uci, san });
    }
  }
  const byName = (a: { san: string }, b: { san: string }) => (a.san < b.san ? -1 : a.san > b.san ? 1 : 0);
  return { checks: checks.sort(byName), captures: captures.sort(byName) };
}

export const ROLE_NAME: Record<Role, string> = { pawn: 'pawn', knight: 'knight', bishop: 'bishop', rook: 'rook', queen: 'queen', king: 'king' };

/** "the knight on d5", "the pawn on h7 and the rook on a8". */
export function namePieces(xs: { square: string; role: Role }[]): string {
  const names = xs.map((x) => `the ${ROLE_NAME[x.role]} on ${x.square}`);
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
