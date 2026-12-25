/**
 * Puzzles chosen by how people of each rating play them (ADR-113).
 *
 * For every puzzle of the pack, Maia-2 (a model of human play trained on Lichess rapid games)
 * gave the probability that a player of each of eleven ratings plays the answer, and the same for
 * the most played wrong move (`pipeline/trainer_pipeline/maia_curves.py`). Those two curves make
 * a puzzle's difficulty a function of rating instead of one number, and three things follow:
 *
 * - **His Maia rating.** Every puzzle he has answered on first sight is an item whose chance of
 *   being solved at each rating is known, so the rating that best explains his answers is the
 *   standard item-response estimate (the same idea as Elo, with the item curves given). It is
 *   called his rating "as Maia reads his puzzles", never a playing strength.
 * - **Step up**: the answer is played rarely at his rating but much more a few hundred points
 *   above it. These positions hold what the next few hundred points of players have learned.
 * - **The common mistake**: one wrong move is what most players at his rating play, and players
 *   above him play it less and less. These positions hold a mistake his peers make and grow out of.
 *
 * Curves say how often people play a move, never whether it is right: right is the pack's answer.
 */
import type { Attempt } from '../db/types';
import type { Puzzle } from './types';

/** One puzzle's curves: `s` for the right answer, `a` for the most played wrong move (`alt`), at `RATINGS`. */
export interface MaiaCurve {
  id: string;
  s: number[];
  alt?: string;
  a?: number[];
}

export interface MaiaCurves {
  ratings: number[];
  byId: Map<string, MaiaCurve>;
}

export type MaiaKind = 'step-up' | 'common-mistake';

/** The file as written by the pipeline: rows of id, answer per mille, then the wrong move and its per mille. */
export interface MaiaFile {
  schema: number;
  ratings: number[];
  rows: ([string, number[]] | [string, number[], string, number[]])[];
}

export function parseCurves(f: MaiaFile): MaiaCurves {
  const byId = new Map<string, MaiaCurve>();
  for (const r of f.rows) {
    const c: MaiaCurve = { id: r[0], s: r[1].map((x) => x / 1000) };
    if (r.length === 4) {
      c.alt = r[2];
      c.a = r[3].map((x) => x / 1000);
    }
    byId.set(c.id, c);
  }
  return { ratings: f.ratings, byId };
}

/** A curve read at any rating: straight lines between the points, flat beyond the ends. */
export function at(ratings: number[], ys: number[], r: number): number {
  if (r <= ratings[0]!) return ys[0]!;
  const n = ratings.length - 1;
  if (r >= ratings[n]!) return ys[n]!;
  let i = 0;
  while (ratings[i + 1]! < r) i++;
  const t = (r - ratings[i]!) / (ratings[i + 1]! - ratings[i]!);
  return ys[i]! + t * (ys[i + 1]! - ys[i]!);
}

export const MAIA = {
  /** How far above his rating a step-up's answer has to become common (the owner's "within some threshold"). */
  REACH: 300,
  /** Step up: the answer is this rare at his rating... */
  STEP_AT_MAX: 0.45,
  STEP_AT_MIN: 0.08,
  /** ...and this common at his rating plus REACH, and rises by at least this much on the way. */
  STEP_ABOVE_MIN: 0.35,
  STEP_RISE_MIN: 0.12,
  /** The common mistake: this many at his rating play the wrong move, at least as many as the answer... */
  MISTAKE_AT_MIN: 0.25,
  /** ...and this many fewer play it 400 above him. */
  MISTAKE_DROP_MIN: 0.1,
  MISTAKE_DROP_AT: 400,
  /** Knowing a puzzle is a puzzle helps: the chance of solving it with no help is this much above playing it in a game. */
  LIFT: 0.15,
  /** The Maia rating's prior when no game rating is known, and its spread. */
  PRIOR_MEAN: 1200,
  PRIOR_SD: 350,
  /** Ratings searched for the estimate. */
  LOW: 800,
  HIGH: 2300,
  STEP: 10,
} as const;

/** What kind of Maia puzzle this one is at rating `r`, if any. */
export function kindAt(ratings: number[], c: MaiaCurve, r: number): MaiaKind | null {
  const s0 = at(ratings, c.s, r);
  const s1 = at(ratings, c.s, r + MAIA.REACH);
  if (c.a && c.alt) {
    const a0 = at(ratings, c.a, r);
    const a1 = at(ratings, c.a, r + MAIA.MISTAKE_DROP_AT);
    if (a0 >= MAIA.MISTAKE_AT_MIN && a0 >= s0 && a0 - a1 >= MAIA.MISTAKE_DROP_MIN) return 'common-mistake';
  }
  if (s0 >= MAIA.STEP_AT_MIN && s0 <= MAIA.STEP_AT_MAX && s1 >= MAIA.STEP_ABOVE_MIN && s1 - s0 >= MAIA.STEP_RISE_MIN) return 'step-up';
  return null;
}

/** How well a puzzle of a kind fits rating `r`: the steeper the rise (or the drop), the more there is to learn. */
function fit(ratings: number[], c: MaiaCurve, r: number, kind: MaiaKind): number {
  if (kind === 'step-up') return at(ratings, c.s, r + MAIA.REACH) - at(ratings, c.s, r);
  return at(ratings, c.a!, r) - at(ratings, c.a!, r + MAIA.MISTAKE_DROP_AT);
}

/** The first answers that tell how he solves on sight: puzzles of the pack, first time, outside the review queue. */
export function evidence(attempts: Attempt[]): Attempt[] {
  return attempts.filter((a) => a.exerciseKind === 'puzzle' && a.exerciseId.startsWith('lichess:') && a.fresh && a.outcome !== 'skipped' && a.context !== 'review');
}

/**
 * His rating as Maia reads his puzzles: the most likely rating, given each first answer's chance
 * of success at each rating (`LIFT + (1 - LIFT) * s(r)`), with a normal prior around his game
 * rating (or `PRIOR_MEAN`). Solved first try with no hint counts as a success; anything else not.
 */
export function maiaRating(curves: MaiaCurves, attempts: Attempt[], prior: { mean: number; sd: number } = { mean: MAIA.PRIOR_MEAN, sd: MAIA.PRIOR_SD }): { rating: number; answers: number } {
  const items: { c: MaiaCurve; ok: boolean }[] = [];
  for (const a of evidence(attempts)) {
    const c = curves.byId.get(a.exerciseId.slice('lichess:'.length));
    if (c) items.push({ c, ok: a.outcome === 'success' });
  }
  let best = prior.mean;
  let bestLog = -Infinity;
  for (let r = MAIA.LOW; r <= MAIA.HIGH; r += MAIA.STEP) {
    let log = -((r - prior.mean) ** 2) / (2 * prior.sd ** 2);
    for (const { c, ok } of items) {
      const p = MAIA.LIFT + (1 - MAIA.LIFT) * at(curves.ratings, c.s, r);
      log += Math.log(ok ? p : 1 - p);
    }
    if (log > bestLog) {
      bestLog = log;
      best = r;
    }
  }
  return { rating: best, answers: items.length };
}

/** A small, stable hash of a string (the day's seed picks among equals the same way on every device). */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * An unseen puzzle of the kind for rating `r`: of those that are that kind at `r`, one of the
 * twelve that fit best, picked by the seed.
 */
export function pickMaia(pool: Puzzle[], curves: MaiaCurves, r: number, kind: MaiaKind, exclude: Set<string>, seed: string): Puzzle | null {
  const fits: { p: Puzzle; f: number }[] = [];
  for (const p of pool) {
    if (exclude.has(p.id) || exclude.has(`lichess:${p.id}`)) continue;
    const c = curves.byId.get(p.id);
    if (!c || kindAt(curves.ratings, c, r) !== kind) continue;
    fits.push({ p, f: fit(curves.ratings, c, r, kind) });
  }
  if (!fits.length) return null;
  fits.sort((x, y) => y.f - x.f || (x.p.id < y.p.id ? -1 : 1));
  const top = fits.slice(0, 12);
  return top[hash(seed) % top.length]!.p;
}

/** The kind asked at the n-th Maia turn of a day: they take turns, step up first. */
export function kindOfTurn(n: number): MaiaKind {
  return n % 2 === 0 ? 'step-up' : 'common-mistake';
}

/** Rounded for saying: to the nearest 50. */
export function roundRating(r: number): number {
  return Math.round(r / 50) * 50;
}

/** A percentage for saying. */
export function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}
