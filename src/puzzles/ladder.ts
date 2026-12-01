/**
 * How hard the next new puzzle is: a ladder inside a sitting (owner, 2026-11-30; ADR-065:
 * "the progression is not great").
 *
 * The practice level (estimateLevel) says where the learner stands and moves a few points a
 * puzzle. Aimed at alone, every sitting was the same flat scatter 250 points wide, with no
 * way up and puzzles far under the level whenever a theme ran short. The ladder gives a
 * sitting a shape:
 *
 *   it starts a little under the level (START), a puzzle that should usually be solved;
 *   each one solved first try makes the next one UP points harder;
 *   each miss makes the next one DOWN points easier;
 *   within LO and HI of the level, and never drawing from under FLOOR while anything else is left.
 *
 * A step up half the size of a step down rests where two in three are solved, about 120
 * points under the level; a run of solves climbs past the level, where it gets hard. The
 * steps are larger than the window puzzles are drawn from (WINDOW), so a step is felt.
 *
 * Nothing is stored: the rung is read from the puzzle answers of the sitting, which ends
 * with GAP_MS without one. A check, the baseline and the test block keep their own fixed
 * difficulty and do not move it.
 */
import type { Attempt } from '../db/types';

export const LADDER = { version: 'ladder-v1', START: -150, UP: 50, DOWN: 100, LO: -250, HI: 150, WINDOW: 60, FLOOR: -300, GAP_MS: 45 * 60_000 };

/** What a puzzle is drawn by: the rating aimed at, how far from it to look first, and the rating not to go under. */
export interface Aim { target: number; window: number; floor: number }

const onLadder = (a: Attempt) => a.exerciseKind === 'puzzle' && !!a.fresh && (a.outcome === 'success' || a.outcome === 'fail') && (a.context === 'apply' || a.context === 'practice');

/** Points above or below the level for the next puzzle, from the answers of this sitting. */
export function ladderOffset(attempts: Attempt[], now: number): number {
  const rows = attempts.filter((a) => onLadder(a) && a.ts <= now).sort((x, y) => x.ts - y.ts);
  // The sitting: the answers at the end with no long gap between them, or before now.
  let from = rows.length;
  let next = now;
  while (from > 0 && next - rows[from - 1]!.ts < LADDER.GAP_MS) {
    next = rows[from - 1]!.ts;
    from--;
  }
  let at = LADDER.START;
  for (const a of rows.slice(from)) at = Math.max(LADDER.LO, Math.min(LADDER.HI, at + (a.outcome === 'success' ? LADDER.UP : -LADDER.DOWN)));
  return at;
}

/** The next rung for a learner at `level`. */
export function ladderAim(level: number, attempts: Attempt[], now: number): Aim {
  return { target: level + ladderOffset(attempts, now), window: LADDER.WINDOW, floor: level + LADDER.FLOOR };
}

/** A fixed difficulty at the level (the test block): the same window as before, the same floor as the ladder. */
export function levelAim(level: number): Aim {
  return { target: level, window: 150, floor: level + LADDER.FLOOR };
}
