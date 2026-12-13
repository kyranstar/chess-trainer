import type { GameRecord, TimeClass } from '../games/types';

/**
 * Since you started training (ADR-095): for each time control with a rated game since the first
 * day of training, the rating before and now, and games won against what the ratings predicted,
 * since and in up to 20 games before. A game's prediction uses the rating its player had going
 * in: the one after the previous rated game of that time control.
 */
export const SINCE = { BEFORE: 20, FEW: 10 } as const;

export interface Tally {
  games: number;
  /** Wins, draws counting half. */
  won: number;
  /** The wins the ratings predicted, draws counting half. */
  predicted: number;
}

export interface SinceRow {
  timeClass: TimeClass;
  from: number | null;
  to: number;
  since: Tally;
  before: Tally | null;
}

/** Elo's expected score for a player against an opponent. */
export const expectedScore = (me: number, opponent: number): number => 1 / (1 + 10 ** ((opponent - me) / 400));

const order = (a: GameRecord, b: GameRecord) => (a.endDate + (a.endTime ?? '') < b.endDate + (b.endTime ?? '') ? -1 : 1);
const score = (r: GameRecord['result']) => (r === 'win' ? 1 : r === 'draw' ? 0.5 : 0);

function tally(rows: { game: GameRecord; going: number }[]): Tally {
  let won = 0, predicted = 0;
  for (const { game, going } of rows) {
    won += score(game.result);
    predicted += expectedScore(going, game.opponentRating!);
  }
  return { games: rows.length, won, predicted };
}

export function sinceStart(games: GameRecord[], start: string | null): SinceRow[] {
  if (!start) return [];
  const out: SinceRow[] = [];
  const classes = new Set(games.map((g) => g.timeClass));
  for (const tc of classes) {
    const rated = games.filter((g) => g.timeClass === tc && g.rated !== false && g.playerRating !== null).sort(order);
    const before = rated.filter((g) => g.endDate < start);
    const since = rated.filter((g) => g.endDate >= start);
    if (!since.length) continue;
    // The rating going into each game; the first game of a kind has only its own.
    const going = new Map<GameRecord, number>();
    rated.forEach((g, i) => going.set(g, i > 0 ? rated[i - 1]!.playerRating! : g.playerRating!));
    const usable = (list: GameRecord[]) => list.filter((g) => g.opponentRating !== null && g.result !== null).map((game) => ({ game, going: going.get(game)! }));
    const was = usable(before.slice(-SINCE.BEFORE));
    out.push({
      timeClass: tc,
      from: before.length ? before[before.length - 1]!.playerRating : null,
      to: since[since.length - 1]!.playerRating!,
      since: tally(usable(since)),
      before: was.length ? tally(was) : null,
    });
  }
  return out.sort((a, b) => b.since.games - a.since.games);
}
