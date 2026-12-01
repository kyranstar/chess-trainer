/**
 * Puzzles that are not worth asking (owner, 2026-11-30; ADR-065: "some of the puzzles are
 * trivial, like ones where there's only one forced move").
 *
 * The pack's gate is about correctness: one move must be clearly best. That says nothing
 * about whether finding it is a task. Two kinds are found here by generating legal moves,
 * never by an engine's opinion or the puzzle's rating:
 *
 *   forced     the solver has almost no choice: the first move is one of fewer than
 *              MIN_CHOICE legal moves (a check to get out of, a king with two squares), or
 *              some later move of the solution is the only legal move. The answer can be
 *              had by trying what is allowed.
 *   recapture  the opponent has just taken something and the answer starts by taking back
 *              on that square: the first move is the one anybody plays.
 *
 * In the pack of 2026.11.10 that is 966 of 8,219 puzzles (579 forced, 387 more a recapture;
 * a test holds the count). They stay in the pack: one that was missed before still comes
 * back in review, by its id. They are only never drawn as something new.
 */
import { applyUci, positionFromFen } from '../chess/rules';
import type { Puzzle } from './types';

/** The fewest legal moves the first move of a puzzle must be chosen from. */
export const MIN_CHOICE = 6;

export type Thin = 'forced' | 'recapture';

const known = new Map<string, Thin | null>();

/** Legal moves by where a piece can go: castling is one, a promotion is one whatever the piece. */
function countLegal(pos: ReturnType<typeof positionFromFen>): number {
  let n = 0;
  for (const tos of pos.allDests().values()) n += tos.size();
  return n;
}

/** Why a puzzle is not worth asking, or null when it is (or when it cannot be read: that is the pack check's business). */
export function thinPuzzle(p: Puzzle): Thin | null {
  const had = known.get(p.id);
  if (had !== undefined) return had;
  let why: Thin | null = null;
  try {
    const moves = p.moves.split(' ');
    let pos = positionFromFen(p.fen);
    const setup = moves[0]!;
    const took = !!pos.board.get(squareOf(setup.slice(2, 4)));
    pos = applyUci(pos, setup);
    for (let i = 1; i < moves.length && !why; i++) {
      if (i % 2 === 1) {
        const choice = countLegal(pos);
        if (choice === 1 || (i === 1 && choice < MIN_CHOICE)) why = 'forced';
        else if (i === 1 && took && moves[1]!.slice(2, 4) === setup.slice(2, 4)) why = 'recapture';
      }
      pos = applyUci(pos, moves[i]!);
    }
  } catch {
    why = null;
  }
  known.set(p.id, why);
  return why;
}

function squareOf(name: string): number {
  return (name.charCodeAt(0) - 97) + 8 * (Number(name[1]) - 1);
}
