/** Deterministic puzzle selection: same inputs and seed always give the same puzzles. */
import type { Band } from '../metrics/metrics';
import { thinPuzzle } from './quality';
import type { Puzzle } from './types';

export interface SelectOptions {
  /** Any of these Lichess theme tags. */
  themes?: string[];
  /** Any of these opening families (OpeningTags). */
  openings?: string[];
  /** Desired puzzle rating (Lichess scale). */
  target: number;
  /** Hard rating limits; when set, the window never widens beyond them. */
  band?: Band;
  count: number;
  /** Puzzle ids to leave out (normally everything the learner has ever attempted). */
  exclude: Set<string>;
  seed: string;
}

export const BASE_WINDOW = 150;

/** Selection options with the two that say how hard: see src/puzzles/ladder.ts. */
export interface Difficulty {
  /** How far from the target to look first (default BASE_WINDOW); doubled until enough are found. */
  window?: number;
  /** Ratings under this are drawn only when nothing at or above it is left. */
  floor?: number;
}

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * A one-move puzzle is a mate in one. It is drawn where mate in one is what is practised, and
 * nowhere else: under "back rank" or "hanging piece" it was a puzzle with nothing to work out
 * (ADR-065).
 */
const ONE_MOVE = 'oneMove';

export function selectPuzzles(pool: Puzzle[], o: SelectOptions & Difficulty): Puzzle[] {
  const oneMoveAsked = !!o.themes?.includes('mateIn1');
  const all = pool.filter(
    (p) =>
      !o.exclude.has(p.id) &&
      (!o.themes?.length || o.themes.some((t) => p.themes.includes(t))) &&
      (!o.openings?.length || o.openings.some((t) => p.opening?.includes(t))) &&
      (!o.band || (p.rating >= o.band.lo && p.rating < o.band.hi)) &&
      (oneMoveAsked || !p.themes.includes(ONE_MOVE)),
  );
  // Under the floor only when there is nothing else: a theme that has run short at the
  // learner's level used to be filled from hundreds of points below it.
  const above = o.floor === undefined ? all : all.filter((p) => p.rating >= o.floor!);
  const eligible = above.length ? above : all;
  if (eligible.length === 0) return [];
  const order = (ps: Puzzle[]) => ps
    .map((p) => ({ p, h: fnv1a(`${o.seed}|${p.id}`) }))
    .sort((a, b) => a.h - b.h || (a.p.id < b.p.id ? -1 : 1))
    .map((x) => x.p);
  // Puzzles with nothing to find are passed over (see ./quality.ts). They are looked at only
  // among those near enough to be drawn, in the order of the draw, so that a selection reads a
  // handful of positions and not the pack.
  let window = o.window ?? BASE_WINDOW;
  for (;;) {
    const near = eligible.filter((p) => Math.abs(p.rating - o.target) <= window);
    const out: Puzzle[] = [];
    for (const p of order(near)) {
      if (thinPuzzle(p)) continue;
      out.push(p);
      if (out.length === o.count) return out;
    }
    if (near.length >= eligible.length) return out;
    window *= 2;
  }
}

/**
 * The positions of a check: `count` unseen ones on the topic inside `band`. Where the band
 * does not hold that many (at the bottom of the pack a topic can have a handful: seven
 * hanging-piece puzzles under 600), it reaches upward 100 points at a time, by `reach` at
 * most, and says which band it ended with: that band is part of what was passed. It never
 * reaches under the band.
 */
export function drawCheck(pool: Puzzle[], o: Omit<SelectOptions, 'band'> & { band: Band; reach: number }): { band: Band; set: Puzzle[] } {
  let band = o.band;
  for (;;) {
    const set = selectPuzzles(pool, { ...o, band });
    if (set.length >= o.count || band.hi >= o.band.hi + o.reach) return { band, set };
    band = { lo: band.lo, hi: band.hi + 100 };
  }
}
