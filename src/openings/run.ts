/**
 * "Play the opening" (ADR-087): a run from move 1 through the learner's repertoire and four of
 * his moves past it, every move of his judged by the rule the app uses on his games (a move that
 * drops his expected score by 20 points or more against the best move is a big error).
 *
 * Why (the case shown to the owner on 13 December 2026): as White after 1.e4 e5 2.Nf3 Nc6 he won
 * 6 of 20 games; in 10 of the 15 with a big error, it came on the move where the game left his
 * repertoire or within three moves after, mostly moves 4 to 7; 5 of his 6 games with 4.Ng5 had
 * one by move 7. His repertoire moves are ones he already plays: the gap is the next few moves,
 * and telling alike positions apart (4.Ng5 against ...Nf6 and against ...d6).
 *
 * Lines: the openings (side and first two moves each) where at least 4 of his 5- and 10-minute
 * games are, and at least 40% of them have a big error by his move 10. Black's moves (or White's,
 * when he is Black) come from two sources in turns: one of those games, replayed up to his error
 * while he follows it (the rare replies that cost him games are not in the statistics), and the
 * Lichess statistics of players at his level, drawn in proportion to how often each move is
 * played (moves under 3% left out). Where neither has a move, the engine plays its best.
 *
 * Everything in this file is pure: the board, the engine and the screen are in ui/OpeningRun.tsx.
 */
import { applyUci, fenOf, positionFromFen, positionKey, sameMove, sanOf } from '../chess/rules';
import type { Attempt } from '../db/types';
import { RULES } from '../games/analyse';
import type { GameRecord } from '../games/types';
import { classifyMove, type OpeningBook, type RepertoireEntry, type Side, START_FEN } from './repertoire';

export const ORUN_VERSION = 'opening-run-v1';
/** His moves past the repertoire that a run asks for. */
export const PAST_REPERTOIRE = 4;
/** A run never asks for more of his moves than this, however deep the repertoire. */
export const MAX_MY_MOVES = 16;
/** A big error by this move of his marks a game as one that went wrong early. */
export const EARLY_MOVES = 10;
/** An opening is trained when this many of his games are in it ... */
export const MIN_GAMES = 4;
/** ... and at least this share of them went wrong early. */
export const MIN_EARLY_SHARE = 0.4;
/** Replies played by fewer than this share of players are left out of the draw. */
export const MIN_REPLY_SHARE = 0.03;
/** Plies that name an opening: two moves each. */
const PREFIX_PLIES = 4;

const hashOf = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  return h >>> 0;
};

/** Games that count: 5- and 10-minute, rated or not, with analysis. */
const counted = (g: GameRecord) => (g.timeClass === 'blitz' || g.timeClass === 'rapid') && !!g.analysis && g.moves.length > PREFIX_PLIES;

/** The big-error rule of the game analysis, at one of his plies. */
export function bigErrorAt(g: GameRecord, ply: number): boolean {
  if (g.analysis?.events.some((e) => e.ply === ply && e.majorError)) return true;
  const d = g.analysis?.decisions.find((x) => x[0] === ply);
  return !!d && d[1] >= (g.majorLoss ?? RULES.majorLoss);
}

/** The ply of his first big error by his move EARLY_MOVES, or null. */
export function earlyError(g: GameRecord): number | null {
  const last = (EARLY_MOVES - 1) * 2 + (g.color === 'white' ? 0 : 1);
  const plies = (g.analysis?.decisions ?? []).map((d) => d[0]).filter((p) => p <= last).sort((a, b) => a - b);
  return plies.find((p) => bigErrorAt(g, p)) ?? null;
}

export interface RunTarget {
  side: Side;
  /** The first two moves each, as UCI. */
  prefix: string[];
  /** His games in it, oldest first. */
  games: GameRecord[];
  /** Those with a big error by his move EARLY_MOVES. */
  early: GameRecord[];
}

const byDate = (a: GameRecord, b: GameRecord) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.endTime ?? '') < (b.endTime ?? '') ? -1 : 1);

/** Games among the last 20 in the line with a big error by move 10: the measure (ADR-087). */
const recentEarly = (t: RunTarget) => t.games.slice(-20).filter((g) => earlyError(g) !== null).length;

/** The openings to train, the one with most early errors in its last 20 games first. */
export function runTargets(games: GameRecord[]): RunTarget[] {
  const groups = new Map<string, RunTarget>();
  for (const g of games.filter(counted).sort(byDate)) {
    const prefix = g.moves.slice(0, PREFIX_PLIES);
    const k = `${g.color}|${prefix.join(',')}`;
    let t = groups.get(k);
    if (!t) groups.set(k, (t = { side: g.color, prefix, games: [], early: [] }));
    t.games.push(g);
    if (earlyError(g) !== null) t.early.push(g);
  }
  return [...groups.values()]
    .filter((t) => t.games.length >= MIN_GAMES && t.early.length / t.games.length >= MIN_EARLY_SHARE)
    .sort((a, b) => recentEarly(b) - recentEarly(a) || b.games.length - a.games.length);
}

/** "1.e4 e5 2.Nf3 Nc6" for a list of UCI moves, from the start or from `fen` at ply `from`. */
export function movesText(ucis: string[], from = 0, fen = START_FEN): string {
  let pos = positionFromFen(fen);
  const out: string[] = [];
  ucis.forEach((u, i) => {
    const san = sanOf(pos, u);
    const ply = from + i;
    out.push(ply % 2 === 0 ? `${ply / 2 + 1}.${san}` : i === 0 ? `${Math.floor(ply / 2) + 1}...${san}` : san);
    pos = applyUci(pos, u);
  });
  return out.join(' ');
}

/** His games in one line (the side and its first four plies), oldest first, as `runTargets` counts them. */
export function lineGames(games: GameRecord[], side: Side, prefix: string[]): GameRecord[] {
  return games.filter((g) => counted(g) && g.color === side && prefix.every((m, i) => g.moves[i] === m)).sort(byDate);
}

/** The plies that name a run's line: its first four. */
export const linePrefix = (line: string[]) => line.slice(0, PREFIX_PLIES);

/** The measure on Progress: games in the line with a big error by move 10, the last 20 beside the ones before. */
export function earlyErrorLines(games: GameRecord[]): { side: Side; prefix: string[]; recent: { games: number; early: number }; before: { games: number; early: number } }[] {
  return runTargets(games).map((t) => {
    const recent = t.games.slice(-20);
    const before = t.games.slice(0, -20);
    const early = (xs: GameRecord[]) => xs.filter((g) => earlyError(g) !== null).length;
    return { side: t.side, prefix: t.prefix, recent: { games: recent.length, early: early(recent) }, before: { games: before.length, early: early(before) } };
  });
}

/** Where the other side's moves come from in one run. */
export type Script =
  | { kind: 'game'; gameId: string; moves: string[] }
  | { kind: 'level'; prefix: string[] }
  | { kind: 'review'; moves: string[] };

export const ORUN_PREFIX = 'orun:';
export const isOrunId = (id: string) => id.startsWith(ORUN_PREFIX);
/** A run's id: the side and the moves played before his last judged move, so a run that went wrong can be replayed. */
export const orunId = (side: Side, line: string[]) => `${ORUN_PREFIX}${side}:${line.join(',')}`;
export function parseOrunId(id: string): { side: Side; line: string[] } | null {
  const m = /^orun:(white|black):([a-h1-8qrbn,]*)$/.exec(id);
  return m ? { side: m[1] as Side, line: m[2] ? m[2].split(',') : [] } : null;
}

const sum = (xs: number[], idx: number[]) => idx.reduce((t, i) => t + (xs[i] ?? 0), 0);

/** The two bands next to each other from his chosen one: 800 to 1200 by default. */
export function bandsFrom(book: OpeningBook | null, band: number): number[] {
  const n = book?.manifest.bands.length ?? 8;
  return band + 1 < n ? [band, band + 1] : [band];
}

/**
 * The other side's move after `played`, or null when the engine should choose. The script's
 * move while his moves match it; else a draw from the statistics in proportion to how often
 * each move is played; nothing when the position is not in them.
 */
export function opponentMove(book: OpeningBook | null, bands: number[], script: Script, played: string[], seed: string): string | null {
  const fixed = script.kind === 'level' ? script.prefix : script.moves;
  const pos = (() => {
    let p = positionFromFen(START_FEN);
    for (const u of played) p = applyUci(p, u);
    return p;
  })();
  if (played.length < fixed.length && played.every((u, i) => u === fixed[i])) {
    const u = fixed[played.length]!;
    try {
      applyUci(pos, u);
      return u;
    } catch {
      // fall through to the statistics
    }
  }
  const data = book?.positions[positionKey(fenOf(pos))];
  if (!data) return null;
  const total = sum(data.n, bands);
  if (!total) return null;
  const pool = data.moves.map((m) => ({ uci: m.uci, w: sum(m.n, bands) })).filter((m) => m.w / total >= MIN_REPLY_SHARE);
  const all = pool.reduce((t, m) => t + m.w, 0);
  if (!all) return null;
  let x = hashOf(`${seed}|${played.length}`) % all;
  for (const m of pool) {
    if (x < m.w) return m.uci;
    x -= m.w;
  }
  return pool[pool.length - 1]!.uci;
}

/** The position after a list of moves from the start. */
export function fenOfLine(ucis: string[]): string {
  let p = positionFromFen(START_FEN);
  for (const u of ucis) p = applyUci(p, u);
  return fenOf(p);
}

/** His move at `ply` replays his game exactly (every move before it too): the game's analysis can judge it. */
export function followsGame(game: GameRecord | undefined, played: string[], uci: string): boolean {
  if (!game || played.length >= game.moves.length) return false;
  const pos = positionFromFen(fenOfLine(played));
  return played.every((u, i) => u === game.moves[i]) && sameMove(pos, uci, game.moves[played.length]!);
}

/** Loss in expected score by the statistics' own engine values, or null when they do not have both. */
export function bookLoss(book: OpeningBook | null, fen: string, uci: string): number | null {
  if (!book) return null;
  const ev = classifyMove(book, positionKey(fen), uci);
  return ev.wp !== undefined && ev.bestWp !== undefined ? Math.max(0, ev.bestWp - ev.wp) : null;
}

/** The loss from two searches: `best` (his side to move before the move) and `reply` (theirs after it); null `reply` when the move ends the game. */
export function searchLoss(fen: string, uci: string, best: { wp: number }, reply: { wp: number } | null): number {
  const after = applyUci(positionFromFen(fen), uci);
  if (after.isCheckmate()) return 0;
  const playedWp = after.isEnd() || !reply ? 50 : 100 - reply.wp;
  return Math.max(0, best.wp - playedWp);
}

export const isBig = (loss: number) => loss >= RULES.majorLoss;

/** The repertoire entry for the position, on his side. */
export function entryAt(entries: RepertoireEntry[], side: Side, fen: string): RepertoireEntry | null {
  const key = positionKey(fen);
  return entries.find((e) => e.side === side && e.positionKey === key) ?? null;
}

export const orunAttempts = (attempts: Attempt[]) => attempts.filter((a) => a.exerciseKind === 'opening-run');

export interface OrunPick { side: Side; script: Script; seed: string; target: RunTarget | null }

/**
 * The day's run (ADR-087): one a day, in practice, after the play-out. Nothing when one was
 * already played in practice today or no opening needs it. Runs take turns: one of his games
 * that went wrong early (newest first, each once), then one drawn from players at his level.
 * Always the line with most early errors now: as it gets better, the next one leads.
 */
export function openingRunForDay(games: GameRecord[], attempts: Attempt[], today: string, dayOf: (ts: number) => string, seed: string): OrunPick | null {
  const runs = orunAttempts(attempts).filter((a) => a.context !== 'review');
  if (runs.some((a) => dayOf(a.ts) === today)) return null;
  const targets = runTargets(games);
  if (!targets.length) return null;
  // The line with most early errors in its last 20 games, until it no longer leads (ADR-087).
  const target = targets[0]!;
  const done = new Set(runs.flatMap((a) => a.themes.filter((t) => t.startsWith('game:')).map((t) => t.slice(5))));
  const fresh = target.early.filter((g) => !done.has(g.id)).reverse();
  const wantGame = runs.filter((a) => a.themes.includes('source:game')).length <= runs.filter((a) => a.themes.includes('source:level')).length;
  const game = wantGame ? fresh[0] : undefined;
  if (game) {
    const err = earlyError(game)!;
    return { side: target.side, target, seed, script: { kind: 'game', gameId: game.id, moves: game.moves.slice(0, err) } };
  }
  return { side: target.side, target, seed, script: { kind: 'level', prefix: target.prefix } };
}
