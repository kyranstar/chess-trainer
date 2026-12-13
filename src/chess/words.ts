/**
 * The board in words, for someone who cannot see it or move a piece with a pointer (ADR-098):
 * the position read off the FEN, a move as "knight f3 to e5", and a move typed as text.
 */
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { canonicalUci, isCheck, isLegalUci, positionFromFen, type Uci } from './rules';

const PIECE_NAME: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

/** The position in words, read off the FEN: "White: king g2, queen e2, …. Black: …". */
export function positionInWords(fen: string): string {
  const side: Record<'White' | 'Black', string[]> = { White: [], Black: [] };
  fen.split(' ')[0]!.split('/').forEach((row, r) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch);
        continue;
      }
      side[ch === ch.toUpperCase() ? 'White' : 'Black'].push(`${PIECE_NAME[ch.toLowerCase()]} ${'abcdefgh'[file]}${8 - r}`);
      file++;
    }
  });
  // By kind, kings first; within a kind by square, a to h.
  const order = (list: string[]) => ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'].flatMap((n) => list.filter((p) => p.startsWith(n)).sort((x, y) => x.slice(-2).localeCompare(y.slice(-2))));
  return `White: ${order(side.White).join(', ')}. Black: ${order(side.Black).join(', ')}.`;
}

/** The piece letter on a square of a FEN ("N", "p"), or null. */
function pieceAt(fen: string, square: string): string | null {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  const row = fen.split(' ')[0]!.split('/')[8 - rank];
  if (!row) return null;
  let f = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) f += Number(ch);
    else if (f++ === file) return ch;
    if (f > file) return null;
  }
  return null;
}

/** A move that led to `fenAfter`, in words: "knight f3 to e5", "castles short", with ", check". */
export function moveInWords(fenAfter: string, uci: Uci): string {
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const letter = pieceAt(fenAfter, to);
  const piece = letter ? PIECE_NAME[letter.toLowerCase()]! : 'piece';
  const castle = piece === 'king' && from[0] === 'e' && (to[0] === 'g' || to[0] === 'c' || to[0] === 'h' || to[0] === 'a') && from[1] === to[1];
  const text = castle ? `castles ${to[0] === 'g' || to[0] === 'h' ? 'short' : 'long'}` : `${uci.length === 5 ? 'pawn' : piece} ${from} to ${to}${uci.length === 5 ? `, promotes to ${piece}` : ''}`;
  let check = false;
  try {
    check = isCheck(positionFromFen(fenAfter));
  } catch {
    check = false;
  }
  return check ? `${text}, check` : text;
}

/** A move typed as text, "Nf3", "nf3", "exd5", "O-O", "0-0", "e8=Q" or "e2e4", as UCI; null when it is not a legal move here. */
export function typedMove(fen: string, text: string): Uci | null {
  const t = text.trim().replace(/0/g, 'O').replace(/[+#!?]+$/, '');
  if (!t) return null;
  const pos = positionFromFen(fen);
  const uci = t.toLowerCase();
  if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci) && isLegalUci(pos, uci)) return canonicalUci(pos, uci);
  const tries = [t, /^[nbrqk][a-h1-8x]/.test(t) && t.length > 2 ? t[0]!.toUpperCase() + t.slice(1) : null, t.replace(/=?([qrbn])$/i, (_, p: string) => `=${p.toUpperCase()}`)];
  for (const s of tries) {
    if (!s) continue;
    const m = parseSan(pos, s);
    if (m && pos.isLegal(m)) return canonicalUci(pos, makeUci(m));
  }
  return null;
}
