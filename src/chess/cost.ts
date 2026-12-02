/**
 * What a line of moves does to the material, in pieces (ADR-081). Counted from the board with
 * the usual worth of the pieces (1, 3, 3, 5, 9): nothing here judges a move. It is used to say
 * what the engine's line after a move that is being tried leads to: "White wins a bishop."
 */
import type { Role } from 'chessops/types';
import { parseSquare } from 'chessops/util';
import { applyUci, type Color, isCheckmate, isLegalUci, legalDests, positionFromFen, type Uci } from './rules';

const WORTH: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
const ROLES: Role[] = ['queen', 'rook', 'bishop', 'knight', 'pawn'];
const SIDE: Record<Color, string> = { white: 'White', black: 'Black' };
const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');
type Pos = ReturnType<typeof positionFromFen>;

function count(pos: Pos, color: Color): Record<Role, number> {
  const n: Record<Role, number> = { pawn: 0, knight: 0, bishop: 0, rook: 0, queen: 0, king: 0 };
  for (const sq of pos.board[color]) n[pos.board.get(sq)!.role]++;
  return n;
}

export interface Cost {
  /** The side that is checkmated at the end of the line, if any. */
  mated: Color | null;
  /** Points gained by the side to move in `fen`, at the end of the line. */
  net: number;
  /** What each side has fewer of at the end than at the start, the dearest first. */
  lost: Record<Color, Role[]>;
  /** How many of the line's moves were counted. */
  plies: number;
}

/**
 * The line is played from `fen` as far as it is legal. A line that stops in the middle of an
 * exchange (its last move a capture that can be taken back) is counted to just before that
 * capture: what is not on the board yet is not claimed.
 */
export function costOf(fen: string, line: Uci[]): Cost {
  const start = positionFromFen(fen);
  const me = start.turn;
  const seen: { pos: Pos; capture: string | null }[] = [];
  let pos = start;
  for (const uci of line) {
    if (!isLegalUci(pos, uci)) break;
    const to = uci.slice(2, 4);
    const taken = pos.board.get(parseSquare(to)!);
    const next = applyUci(pos, uci);
    seen.push({ pos: next, capture: taken && taken.color !== pos.turn ? to : null });
    pos = next;
  }
  while (seen.length) {
    const last = seen[seen.length - 1]!;
    if (!last.capture || isCheckmate(last.pos)) break;
    const takesBack = [...legalDests(last.pos).values()].some((tos) => tos.includes(last.capture!));
    if (!takesBack) break;
    seen.pop();
  }
  const end = seen.length ? seen[seen.length - 1]!.pos : start;
  const lost: Cost['lost'] = { white: [], black: [] };
  let net = 0;
  for (const color of ['white', 'black'] as const) {
    const a = count(start, color);
    const b = count(end, color);
    for (const role of ROLES) {
      const d = a[role] - b[role];
      net += (color === me ? -1 : 1) * d * WORTH[role];
      for (let i = 0; i < d; i++) lost[color].push(role);
    }
  }
  return { mated: isCheckmate(end) ? end.turn : null, net, lost, plies: seen.length };
}

const list = (roles: Role[]) => {
  const names = roles.map((r) => `a ${r}`);
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
};

/** The cost in a few words: "White wins a bishop.", "Black wins a rook for a knight.", "No piece is lost." */
export function costLine(cost: Cost): string {
  if (cost.mated) return `${SIDE[other(cost.mated)]} mates.`;
  // The same piece gone from both sides is a trade and is left out of the sentence.
  const w = [...cost.lost.white];
  const b = [...cost.lost.black];
  for (const role of ROLES) {
    while (w.includes(role) && b.includes(role)) {
      w.splice(w.indexOf(role), 1);
      b.splice(b.indexOf(role), 1);
    }
  }
  const worth = (xs: Role[]) => xs.reduce((n, r) => n + WORTH[r], 0);
  const whiteAhead = worth(b) - worth(w);
  // Pawns for pawns is not worth a sentence; pieces for pieces of the same worth is said as a trade.
  if (whiteAhead === 0) return [...cost.lost.white, ...cost.lost.black].some((r) => r !== 'pawn') ? 'An even trade.' : 'No piece is lost.';
  const winner: Color = whiteAhead > 0 ? 'white' : 'black';
  const [won, gave] = winner === 'white' ? [b, w] : [w, b];
  return `${SIDE[winner]} wins ${list(won)}${gave.length ? ` for ${list(gave)}` : ''}.`;
}

/** The position with the move passed to the other side, or null when that is not a legal position (the side to move is in check). */
export function passed(fen: string): string | null {
  const pos = positionFromFen(fen);
  if (pos.isCheck()) return null;
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  return parts.join(' ');
}
