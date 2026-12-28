/**
 * How hard the next new puzzle is: a ladder inside a sitting (owner, 2026-11-30; ADR-065:
 * "the progression is not great"; 2026-12-01, ADR-067: "it should start easier for players
 * who are new to the game, and maybe have one 'hard' puzzle at the end").
 *
 * The practice level (estimateLevel) says where the learner stands and moves a few points a
 * puzzle. Aimed at alone, every sitting was the same flat scatter 250 points wide, with no
 * way up and puzzles far under the level whenever a theme ran short. The ladder gives a
 * sitting a shape:
 *
 *   it starts under the level (START), a puzzle that is solved three times in four;
 *   each one solved first try makes the next one UP points harder;
 *   each miss makes the next one DOWN points easier;
 *   within LO and HI of the level, and never drawing from under FLOOR while anything else is left.
 *
 * A step up half the size of a step down rests where two in three are solved, about 120
 * points under the level; a run of solves climbs past the level, where it gets hard. The
 * steps are larger than the window puzzles are drawn from (WINDOW), so a step is felt.
 *
 * While the level rests on fewer than UNSURE answers it is a guess (a new person starts low,
 * see LEVEL_NEW), and the ladder finds the person instead of waiting for the estimate: a
 * solve is worth UNSURE_UP and the top is UNSURE_HI. Someone far above their starting level
 * is asked puzzles near their strength by the fifth; someone at it is not thrown about,
 * because a miss still takes DOWN. What was climbed is kept when the level becomes sure: the
 * rung is not pulled back to HI, it only stops rising above it.
 *
 * Nothing is stored: the rung is read from the puzzle answers of the sitting, which ends
 * with GAP_MS without one. A check, the baseline and the test block keep their own fixed
 * difficulty and do not move it. The last position of a session is one above the level
 * (stretchAim), said to be so before it is asked.
 */
import type { Attempt } from '../db/types';
import { measures } from '../metrics/metrics';

export const LADDER = {
  version: 'ladder-v2', START: -200, UP: 50, DOWN: 100, LO: -250, HI: 150, WINDOW: 60, FLOOR: -300, GAP_MS: 45 * 60_000,
  UNSURE: 12, UNSURE_UP: 150, UNSURE_HI: 400,
  /** The hard one that ends a session: this far over the level, and never under STRETCH_FLOOR over it. */
  STRETCH: 200, STRETCH_FLOOR: 100,
  /** The warm-up's positions (ADR-108): this far under the level at either practice difficulty. */
  WARMUP: 200,
};

/** What a puzzle is drawn by: the rating aimed at, how far from it to look first, and the rating not to go under. */
export interface Aim { target: number; window: number; floor: number }

/** The answers the level is worked out from (as in estimateLevel). */
const counted = (a: Attempt) => measures(a) && !!a.fresh && (a.outcome === 'success' || a.outcome === 'fail');
const onLadder = (a: Attempt) => counted(a) && (a.context === 'apply' || a.context === 'practice');

/** Points above or below the level for the next puzzle, from the answers of this sitting. */
export function ladderOffset(attempts: Attempt[], now: number): number {
  const all = attempts.filter((a) => counted(a) && a.ts <= now).sort((x, y) => x.ts - y.ts);
  const rows = all.filter(onLadder);
  // The sitting: the answers at the end with no long gap between them, or before now.
  let from = rows.length;
  let next = now;
  while (from > 0 && next - rows[from - 1]!.ts < LADDER.GAP_MS) {
    next = rows[from - 1]!.ts;
    from--;
  }
  const sitting = new Set(rows.slice(from));
  let at = LADDER.START;
  let before = 0;
  for (const a of all) {
    if (sitting.has(a)) {
      // How many answers the level rested on when this one was given.
      const unsure = (a.rating === null ? LADDER.UNSURE : before) < LADDER.UNSURE;
      const top = Math.max(at, unsure ? LADDER.UNSURE_HI : LADDER.HI);
      at = a.outcome === 'success' ? Math.min(top, at + (unsure ? LADDER.UNSURE_UP : LADDER.UP)) : Math.max(LADDER.LO, at - LADDER.DOWN);
    }
    if (a.rating !== null) before++;
  }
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

/** The hard one a session ends with: over the level, whatever the sitting was like. */
export function stretchAim(level: number): Aim {
  return { target: level + LADDER.STRETCH, window: LADDER.WINDOW, floor: level + LADDER.STRETCH_FLOOR };
}

/** The warm-up's easy positions (ADR-108): under the level, whatever the sitting was like; they do not move it. */
export function warmupAim(level: number): Aim {
  return { target: level - LADDER.WARMUP, window: LADDER.WINDOW, floor: level + LADDER.FLOOR - LADDER.WARMUP };
}
