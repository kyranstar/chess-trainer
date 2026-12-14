/**
 * "Find the move" links (ADR-090): one public Lichess puzzle carried whole in the address, so a
 * friend opens it straight on the board with nothing downloaded first. The link holds the
 * puzzle's name, the position before the other side's move, and the line:
 *
 *   #/try/<id>/<board, rows joined by ->_<turn>_<castling>_<en passant>/<moves joined by .>
 *
 * A link is read only if every part checks out: a legal position, a line of legal moves, at
 * most MAX_MOVES of them. Anything else is not a shared position, and the app opens as usual.
 */
import { applyUci, isLegalUci, positionFromFen } from '../chess/rules';
import type { Puzzle } from '../puzzles/types';

export const MAX_MOVES = 20;
const ID = /^[A-Za-z0-9]{1,12}$/;
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

type Line = Pick<Puzzle, 'id' | 'fen' | 'moves'>;

/** The route, without the leading "#/". */
export function tryPath(p: Line): string {
  const [board, turn, castling, ep] = p.fen.split(' ');
  return `try/${p.id}/${board!.replace(/\//g, '-')}_${turn}_${castling}_${ep}/${p.moves.split(' ').join('.')}`;
}

/** The whole address of the link: the app's address and the route. */
export function tryHref(p: Line, appAddress: string): string {
  return `${appAddress.replace(/#.*$/, '')}#/${tryPath(p)}`;
}

/** The puzzle a route's parts hold (["try", id, position, moves]), or null if it is not a sound one. */
export function readTry(parts: string[]): Puzzle | null {
  if (parts[0] !== 'try' || parts.length !== 4) return null;
  const [, id, place, line] = parts as [string, string, string, string];
  if (!ID.test(id)) return null;
  const bits = place.split('_');
  if (bits.length !== 4 || !/^[1-8pnbrqkPNBRQK-]{15,71}$/.test(bits[0]!)) return null;
  const fen = `${bits[0]!.replace(/-/g, '/')} ${bits[1]} ${bits[2]} ${bits[3]} 0 1`;
  const moves = line.split('.');
  // The other side's move, then his and the reply by turns: a line that is solved ends on his move, so its length is even.
  if (moves.length < 2 || moves.length > MAX_MOVES || moves.length % 2 !== 0 || !moves.every((m) => UCI.test(m))) return null;
  try {
    let pos = positionFromFen(fen);
    for (const m of moves) {
      if (!isLegalUci(pos, m)) return null;
      pos = applyUci(pos, m);
    }
  } catch {
    return null;
  }
  return { id, fen, moves: moves.join(' '), rating: 0, rd: 0, pop: 0, plays: 0, themes: [], game: '' };
}

/** The shared puzzle in an address's hash ("#/try/…"), or null. */
export function tryFromHash(hash: string): Puzzle | null {
  const path = hash.replace(/^#\/?/, '').split('?')[0] ?? '';
  try {
    return readTry(path.split('/').filter(Boolean).map(decodeURIComponent));
  } catch {
    return null;
  }
}
