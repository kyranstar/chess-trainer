/**
 * What a capture wins, said in fixed sentences (ADR-080). Each sentence is filled in from the
 * position by the rules library and nothing else: which piece was taken, which pieces can take
 * back on that square, and what the two pieces are worth by the usual count. Nothing here says
 * a move is good or bad beyond that count, and the positions these sentences are used on are
 * chosen so that the count is the whole story (see `byHand.test.ts` and the pipeline's gate).
 */
import type { Role } from 'chessops/types';
import { parseSquare } from 'chessops/util';
import { applyUci, type Color, fenOf, legalDests, positionFromFen, type Uci } from '../chess/rules';

export const WORTH: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };
const SIDE: Record<Color, string> = { white: 'White', black: 'Black' };
const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');

export interface CaptureFacts {
  mover: Color;
  /** The piece that moves. */
  by: Role;
  /** The square it lands on. */
  square: string;
  /** What it takes there; null when the move takes nothing. */
  taken: Role | null;
  /** The other side's moves that take back on that square, the cheapest piece first. */
  back: { uci: Uci; role: Role }[];
  /** The position after the move. */
  after: string;
}

export function captureFacts(fen: string, uci: Uci): CaptureFacts {
  const pos = positionFromFen(fen);
  const mover = pos.turn;
  const from = parseSquare(uci.slice(0, 2))!;
  const to = parseSquare(uci.slice(2, 4))!;
  const piece = pos.board.get(from);
  if (!piece) throw new Error(`No piece on ${uci.slice(0, 2)} in ${fen}`);
  const target = pos.board.get(to);
  // A pawn that moves diagonally onto an empty square takes a pawn in passing.
  const passing = piece.role === 'pawn' && !target && uci[0] !== uci[2];
  const taken: Role | null = target && target.color !== mover ? target.role : passing ? 'pawn' : null;
  const next = applyUci(pos, uci);
  const square = uci.slice(2, 4);
  const back: CaptureFacts['back'] = [];
  for (const [f, tos] of legalDests(next)) {
    if (!tos.includes(square)) continue;
    const role = next.board.get(parseSquare(f)!)?.role;
    if (role) back.push({ uci: `${f}${square}`, role });
  }
  back.sort((a, b) => WORTH[a.role] - WORTH[b.role] || (a.uci < b.uci ? -1 : 1));
  return { mover, by: piece.role, square, taken, back, after: fenOf(next) };
}

/** After the move that was asked for: a piece taken that nothing can take back. */
export function wonLine(fen: string, uci: Uci): string {
  const f = captureFacts(fen, uci);
  if (!f.taken || f.back.length) throw new Error(`Not a capture of an unprotected piece: ${uci} in ${fen}`);
  return `No ${other(f.mover)} piece can take back on ${f.square}. ${SIDE[f.mover]} has won a ${f.taken}.`;
}

export interface Miss {
  text: string;
  /** The other side's reply, when the move was a capture that is taken back. */
  reply: Uci | null;
  /** The position to show: after the move, and after the reply when there is one. */
  fen: string;
}

/** After another legal move, in a position where one piece of the other side is unprotected. */
export function missOf(fen: string, uci: Uci): Miss {
  const f = captureFacts(fen, uci);
  const them = other(f.mover);
  const still = `One ${them} piece is unprotected.`;
  if (!f.taken) return { text: `That move takes nothing. ${still}`, reply: null, fen: f.after };
  const first = f.back[0];
  if (!first) return { text: `That wins a ${f.taken}. A piece worth more can be taken for nothing.`, reply: null, fen: f.after };
  const trade = `A ${f.by} for a ${f.taken}`;
  const count = WORTH[f.by] === WORTH[f.taken] ? `${trade}: nothing is won.` : WORTH[f.by] > WORTH[f.taken] ? `${trade}: ${SIDE[f.mover]} has lost material.` : `${trade}.`;
  return {
    text: `The ${first.role} takes back. ${count} Another ${them} piece is unprotected.`,
    reply: first.uci,
    fen: fenOf(applyUci(positionFromFen(f.after), first.uci)),
  };
}
