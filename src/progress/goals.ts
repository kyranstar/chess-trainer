/**
 * The two goals the play-out and the opening run were built to reach (ADR-097), on Progress.
 * Each starts on the day of the first run of its kind and is decided by the next 20 games:
 *  - material lost to a move, per 40 moves, in the time control where it was higher in the 20
 *    rated games before (5-minute for him: 2.6, goal 1.6, as the page of ADR-086 set it);
 *  - games with a big error by move 10 in the run's line (11 of 20 for him, goal 5, ADR-087).
 * A goal's number is worked out from the 20 games before, so it is the same for anyone.
 */
import type { Attempt } from '../db/types';
import type { GameRecord } from '../games/types';
import { isPlayoutId, lossRate } from '../games/playout';
import { earlyError, isOrunId, lineGames, linePrefix, parseOrunId } from '../openings/run';
import type { Side } from '../openings/repertoire';

export const GOALS = { GAMES: 20, MIN_BEFORE: 10, LOSS_CUT: 0.6, EARLY_CUT: 0.5 };

export interface LossGoal {
  kind: 'loss';
  start: string;
  timeClass: 'blitz' | 'rapid';
  /** Per 40 moves in the 20 rated games before the start. */
  before: { games: number; per40: number };
  target: number;
  /** The first 20 rated games from the start. */
  since: { games: number; per40: number | null };
  met: boolean | null;
}
export interface EarlyGoal {
  kind: 'early';
  start: string;
  side: Side;
  prefix: string[];
  before: { games: number; early: number };
  target: number;
  since: { games: number; early: number };
  met: boolean | null;
}
export type Goal = LossGoal | EarlyGoal;

const round1 = (x: number) => Math.round(x * 10) / 10;

function firstDay(attempts: Attempt[], is: (id: string) => boolean, dayOf: (ts: number) => string): { day: string; id: string } | null {
  let first: Attempt | null = null;
  for (const a of attempts) if (is(a.exerciseId) && (!first || a.ts < first.ts)) first = a;
  return first ? { day: dayOf(first.ts), id: first.exerciseId } : null;
}

export function lossGoal(games: GameRecord[], start: string): LossGoal | null {
  const options = (['blitz', 'rapid'] as const).map((tc) => ({ tc, before: lossRate(games, tc, { before: start, last: GOALS.GAMES }), all: lossRate(games, tc, { before: start }) }))
    .filter((o) => o.before.games >= GOALS.MIN_BEFORE && o.before.per40 !== null && o.before.per40 > 0)
    .sort((a, b) => b.before.per40! - a.before.per40!);
  const o = options[0];
  if (!o) return null;
  const target = round1(Math.min(round1(o.before.per40!) * GOALS.LOSS_CUT, o.all.per40!));
  // The first 20 rated games from the start (lossRate's `last` keeps the latest ones).
  const from = games.filter((g) => g.rated !== false && g.timeClass === o.tc && g.analysis && g.date >= start)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.endTime ?? '') < (b.endTime ?? '') ? -1 : 1)).slice(0, GOALS.GAMES);
  const since = lossRate(from, o.tc);
  const per40 = since.per40 === null ? null : round1(since.per40);
  return {
    kind: 'loss', start, timeClass: o.tc,
    before: { games: o.before.games, per40: round1(o.before.per40!) }, target,
    since: { games: since.games, per40 },
    met: since.games < GOALS.GAMES || per40 === null ? null : per40 <= target,
  };
}

export function earlyGoal(games: GameRecord[], start: string, side: Side, line: string[]): EarlyGoal | null {
  const prefix = linePrefix(line);
  const all = lineGames(games, side, prefix);
  const before = all.filter((g) => g.date < start).slice(-GOALS.GAMES);
  if (before.length < GOALS.MIN_BEFORE) return null;
  const early = (xs: GameRecord[]) => xs.filter((g) => earlyError(g) !== null).length;
  const b = early(before);
  if (b === 0) return null;
  const target = Math.floor((b / before.length) * GOALS.GAMES * GOALS.EARLY_CUT);
  const since = all.filter((g) => g.date >= start).slice(0, GOALS.GAMES);
  const e = early(since);
  return {
    kind: 'early', start, side, prefix,
    before: { games: before.length, early: b }, target,
    since: { games: since.length, early: e },
    met: since.length < GOALS.GAMES ? null : e <= target,
  };
}

/** The goals in force: each from the day of its first run, when there are games enough before it. */
export function goalsOf(games: GameRecord[], attempts: Attempt[], dayOf: (ts: number) => string): Goal[] {
  const out: Goal[] = [];
  const p = firstDay(attempts, isPlayoutId, dayOf);
  if (p) { const g = lossGoal(games, p.day); if (g) out.push(g); }
  const o = firstDay(attempts, isOrunId, dayOf);
  const parsed = o && parseOrunId(o.id);
  if (o && parsed) { const g = earlyGoal(games, o.day, parsed.side, parsed.line); if (g) out.push(g); }
  return out;
}
