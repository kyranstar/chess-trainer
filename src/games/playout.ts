/**
 * "Play it out" (ADR-086): a short run of moves from one of the learner's own games, played
 * against his opponent's moves (while he follows the game) or the engine (once he leaves it),
 * with every move of his checked for safety by the rule behind the app's "lost material" label.
 *
 * Why (the case shown to the owner on 12 December 2026): in his rated 5-minute games one move
 * in 21 lost two pawns' worth or more (38 in 812), one in 50 in 10-minute games; he spent longer
 * on those moves than on others, and spotted half of his own unsafe moves when asked. Puzzles
 * and "Is this move safe?" both tell him that something is there; a game never does. A run of
 * six moves, starting a few moves before a real loss and saying nothing of where the danger is,
 * asks for the check the way a game does.
 *
 * Positions: two runs in three start 1 to 4 of his moves before one of his losses of material
 * (the losing move lands anywhere in the six), one in three from a stretch of a game where he
 * lost nothing, so that a trap is not a given. 5-minute games first, newest first, the two
 * common kinds of loss (a piece already attacked, the piece just moved) before the rest.
 *
 * Everything in this file is pure: the board, the engine and the screen are in ui/Playout.tsx.
 */
import type { Role } from 'chessops/types';
import { parseSquare } from 'chessops/util';
import { ucisOfSanLine } from '../chess/line';
import { applyUci, type Color, fenAfter, fenOf, positionFromFen, sanOf } from '../chess/rules';
import type { Attempt } from '../db/types';
import { lineEnd, material, RULES, targetKind } from './analyse';
import { firstLoss } from './motifs';
import type { DecisionFact, GameEvent, GameRecord } from './types';

/** Moves of his in one run. */
export const PLAYOUT_MOVES = 6;
export const PLAYOUT_VERSION = 'playout-v1';
/** The engine's budget for judging one move on the phone (the device analysis uses the same). */
export const PLAYOUT_NODES = 60_000;
/** A run does not start before his move of this number: the first moves are book, not checks. */
const FIRST_MOVE = 3;
/** One run in this many starts from a stretch with no loss in it. */
const CLEAN_EVERY = 3;
/** Runs counted for the level, and the shares that move it. */
export const LEVEL_WINDOW = 10;
const LEVEL_MIN = 5;

export type CheckKind = 'attacked' | 'moved' | 'after' | 'mate';

export interface PlayoutItem {
  /** `playout:<gameId>:<ply>`: the ply of the losing move, or of the first move of a clean stretch. */
  id: string;
  gameId: string;
  anchorPly: number;
  kind: 'loss' | 'clean';
  /** For a loss: which look would have caught it (orders the queue). */
  check: CheckKind | null;
  timeClass: GameRecord['timeClass'];
  date: string;
  color: Color;
}

export const playoutId = (gameId: string, ply: number) => `playout:${gameId}:${ply}`;
export const isPlayoutId = (id: string) => id.startsWith('playout:');
export function parsePlayoutId(id: string): { gameId: string; ply: number } | null {
  const m = /^playout:(.+):(\d+)$/.exec(id);
  return m ? { gameId: m[1]!, ply: Number(m[2]) } : null;
}

const minPly = (color: Color) => (FIRST_MOVE - 1) * 2 + (color === 'white' ? 0 : 1);
const counted = (g: GameRecord) => g.rated !== false && (g.timeClass === 'blitz' || g.timeClass === 'rapid') && !!g.analysis?.facts?.length;
const isLoss = (e: GameEvent) => e.majorError && e.errorLabel === 'loses-material';

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  return h >>> 0;
}

/** The position before the move at `ply` of the game. */
export function fenAtPly(game: Pick<GameRecord, 'moves'>, ply: number): string {
  let pos = positionFromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  for (let i = 0; i < ply && i < game.moves.length; i++) pos = applyUci(pos, game.moves[i]!);
  return fenOf(pos);
}

/**
 * The look that would have caught a move that lost material: the piece just moved was taken
 * ('moved'), a piece that stood attacked before the move and was not moved was taken
 * ('attacked'), or something else that only shows after the move, a fork or a capture after a
 * quiet move ('after'). `reply` is the opponent's line after the move.
 */
export function checkOf(fen: string, uci: string, reply: string[], me: Color): { kind: CheckKind; square: string | null; role: Role | null; from: string | null } {
  let afterFen: string;
  try {
    afterFen = fenAfter(fen, [uci]);
  } catch {
    return { kind: 'after', square: null, role: null, from: null };
  }
  // firstLoss leaves out a capture on the last move of the line (a recapture may follow), so a
  // line of one move is taken with a quiet move after it.
  const lost = firstLoss(afterFen, [...reply, '0000'], me);
  if (!lost) return { kind: 'after', square: null, role: null, from: null };
  // Where the piece that takes it comes from: the first move of the line onto that square.
  let from: string | null = null;
  let pos = positionFromFen(afterFen);
  for (const m of reply) {
    if (m.slice(2, 4) === lost.square && pos.turn !== me) {
      from = m.slice(0, 2);
      break;
    }
    try {
      pos = applyUci(pos, m);
    } catch {
      break;
    }
  }
  // The piece just moved, taken by the very first reply: "what can take on that square" catches it.
  if (lost.square === uci.slice(2, 4) && reply[0]?.slice(2, 4) === lost.square) return { kind: 'moved', square: lost.square, role: lost.role, from };
  try {
    const before = positionFromFen(fen);
    const sq = parseSquare(lost.square)!;
    const piece = before.board.get(sq);
    const them: Color = me === 'white' ? 'black' : 'white';
    if (piece && piece.color === me && before.kingAttackers(sq, them, before.board.occupied).nonEmpty()) return { kind: 'attacked', square: lost.square, role: lost.role, from };
  } catch {
    // fall through
  }
  return { kind: 'after', square: lost.square, role: lost.role, from };
}

/**
 * Every position a run can start from, in the learner's rated blitz and rapid games with
 * analysis: each loss of material, and one clean stretch a game (six moves of his with no big
 * mistake, from an open position).
 */
export function playoutItems(games: GameRecord[]): PlayoutItem[] {
  const out: PlayoutItem[] = [];
  for (const g of games) {
    if (!counted(g)) continue;
    const events = g.analysis!.events;
    const facts = g.analysis!.facts!;
    const base = { gameId: g.id, timeClass: g.timeClass, date: g.date, color: g.color };
    for (const e of events) {
      if (!isLoss(e) || e.ply < minPly(g.color) + 2) continue;
      let reply: string[] = [];
      try {
        reply = e.refutation ? ucisOfSanLine(fenAfter(e.fen, [e.played]), e.refutation) : [];
      } catch {
        reply = [];
      }
      out.push({ ...base, id: playoutId(g.id, e.ply), anchorPly: e.ply, kind: 'loss', check: checkOf(e.fen, e.played, reply, g.color).kind });
    }
    // A clean stretch: six decisions in a row with no big mistake and no avoidable loss, the
    // first from an undecided position; the one nearest the middle of the game.
    const bad = new Set(events.filter((e) => e.majorError || e.target).map((e) => e.ply));
    const plies = facts.map((f) => f.ply);
    let pick: number | null = null;
    const mid = g.moves.length / 2;
    for (let i = 0; i + PLAYOUT_MOVES <= plies.length; i++) {
      const start = plies[i]!;
      if (start < minPly(g.color) + 4) continue;
      const window = plies.slice(i, i + PLAYOUT_MOVES);
      if (window.some((p) => bad.has(p))) continue;
      const wp = facts[i]!.wp;
      if (wp < 25 || wp > 75) continue;
      if (pick === null || Math.abs(start - mid) < Math.abs(pick - mid)) pick = start;
    }
    if (pick !== null) out.push({ ...base, id: playoutId(g.id, pick), anchorPly: pick, kind: 'clean', check: null });
  }
  return out;
}

const CHECK_ORDER: Record<CheckKind, number> = { attacked: 0, moved: 0, after: 1, mate: 1 };
const TC_ORDER = (t: GameRecord['timeClass']) => (t === 'blitz' ? 0 : 1);

/**
 * The queue order: 5-minute games first, newest first, the two common kinds of loss first; one
 * run from each game before a second from any (a game with five losses would otherwise fill a
 * week with the same opening).
 */
export function orderItems(items: PlayoutItem[]): PlayoutItem[] {
  const sorted = items.slice().sort((a, b) =>
    TC_ORDER(a.timeClass) - TC_ORDER(b.timeClass)
    || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)
    || (a.check && b.check ? CHECK_ORDER[a.check] - CHECK_ORDER[b.check] : 0)
    || b.anchorPly - a.anchorPly);
  const round = new Map<string, number>();
  const ranked = sorted.map((item, i) => {
    const r = round.get(item.gameId) ?? 0;
    round.set(item.gameId, r + 1);
    return { item, r, i };
  });
  return ranked.sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.item);
}

/** Play-outs already put in front of him (any answer counts; a run is new only once). */
export const playoutAttempts = (attempts: Attempt[]) => attempts.filter((a) => a.exerciseKind === 'playout');

/** The next new run: two in three from a loss, one in three from a clean stretch, the other kind when one has run out. */
export function nextPlayout(items: PlayoutItem[], attempts: Attempt[]): PlayoutItem | null {
  const done = new Set(playoutAttempts(attempts).map((a) => a.exerciseId));
  const fresh = items.filter((i) => !done.has(i.id));
  const want: PlayoutItem['kind'] = done.size % CLEAN_EVERY === CLEAN_EVERY - 1 ? 'clean' : 'loss';
  const pool = fresh.filter((i) => i.kind === want);
  return orderItems(pool.length ? pool : fresh)[0] ?? null;
}

export type Level = 'near' | 'normal' | 'far';

/**
 * How far before the loss runs start, from his last runs seen for the first time (review runs
 * left out): passing 8 in 10 moves them further back and shows his seconds on each move;
 * passing fewer than 4 in 10 starts them one move before the loss.
 */
export function levelOf(attempts: Attempt[]): Level {
  const firsts = playoutAttempts(attempts).filter((a) => a.context !== 'review' && a.outcome !== 'skipped').sort((a, b) => a.ts - b.ts).slice(-LEVEL_WINDOW);
  if (firsts.length < LEVEL_MIN) return 'normal';
  const share = firsts.filter((a) => a.outcome === 'success').length / firsts.length;
  return share >= 0.8 ? 'far' : share < 0.4 ? 'near' : 'normal';
}

const RANGE: Record<Level, [number, number]> = { near: [1, 1], normal: [1, 4], far: [3, 5] };

/** The ply a stored attempt started from (`start:<ply>` theme). */
export const startOf = (a: Pick<Attempt, 'themes'>): number | null => {
  const t = a.themes.find((x) => x.startsWith('start:'));
  return t ? Number(t.slice(6)) : null;
};

/**
 * Where a run starts. A clean stretch starts at its own first move. A loss starts 1 to 4 of
 * his moves before the losing move, by a hash of `seed` (the level can narrow or move the
 * range). In review, one move earlier than the last time, so the trap is not met in the same
 * place twice. Never before his move of FIRST_MOVE.
 */
export function startPly(item: PlayoutItem, level: Level, seed: string, last?: number | null): number {
  if (item.kind === 'clean') return item.anchorPly;
  const lo = minPly(item.color);
  if (last !== undefined && last !== null) return Math.max(lo, last - 2);
  const [a, b] = RANGE[level];
  const k = a + (hash(`${seed}|${item.id}`) % (b - a + 1));
  let start = item.anchorPly - 2 * k;
  while (start < lo) start += 2;
  return Math.min(start, item.anchorPly);
}

export interface Verdict {
  unsafe: boolean;
  mate: boolean;
}

/**
 * The game's own record for a move he played there: unsafe exactly when the analysis counted it
 * as an avoidable loss of two points or more, or an avoidable short mate (analysis `target`).
 */
export function verdictFromGame(game: GameRecord, ply: number): Verdict | null {
  const fact = game.analysis?.facts?.find((f) => f.ply === ply);
  const decision = game.analysis?.decisions.find((d) => d[0] === ply);
  if (!fact || !decision) return null;
  const t = targetKind(fact, decision[1]);
  // The game's own label counts too: a move labelled as losing material is what the runs start
  // from, and replaying it must stop the run (the label and the avoidable-loss test differ when
  // the best move also lost something).
  const e = game.analysis?.events.find((x) => x.ply === ply && x.majorError && (x.errorLabel === 'loses-material' || x.errorLabel === 'allows-mate'));
  return { unsafe: t !== null || !!e, mate: t === 'mate' || e?.errorLabel === 'allows-mate' };
}

export interface SearchLine {
  /** Expected score (0-100) for the side to move. */
  wp: number;
  pv: string[];
  mate: number | null;
}

/**
 * The same rule on the phone's own searches, for a move off the game: `best` from the position
 * before the move, `reply` from the position after it (the opponent to move).
 */
export function verdictFromSearch(fen: string, uci: string, best: SearchLine, reply: SearchLine | null): Verdict {
  const pos = positionFromFen(fen);
  const me = pos.turn;
  const after = applyUci(pos, uci);
  const here = material(pos, me);
  const bestLine = lineEnd(fen, best.pv, me);
  let playedWp: number;
  let played: { balance: number; settled: boolean };
  let replyMate: number | null = null;
  if (after.isCheckmate()) {
    playedWp = 100;
    played = { balance: material(after, me), settled: true };
  } else if (after.isEnd() || !reply) {
    playedWp = after.isEnd() ? 50 : best.wp;
    played = { balance: material(after, me), settled: after.isEnd() };
  } else {
    playedWp = 100 - reply.wp;
    played = lineEnd(fenOf(after), reply.pv, me);
    replyMate = reply.mate;
  }
  const loss = Math.max(0, best.wp - playedWp);
  const mated = !after.isEnd() && replyMate !== null && replyMate > 0 && replyMate <= 3 && !(best.mate !== null && best.mate < 0);
  const fact: DecisionFact = {
    ply: 0, wp: best.wp, played: played.balance - here, best: bestLine.balance - here,
    ...(mated ? { mated: true as const } : {}),
    ...(!(bestLine.settled && played.settled) ? { unsure: true as const } : {}),
  };
  const t = targetKind(fact, loss);
  // The game analysis's label on the same numbers: a big drop in the score with two points or
  // more gone in the reply's line, or a short mate allowed.
  const label = loss >= RULES.majorLoss && (mated || (!fact.unsure && fact.played <= -RULES.materialSwing));
  return { unsafe: t !== null || label, mate: t === 'mate' || (label && mated) };
}

const ROLE_NAME: Record<Role, string> = { pawn: 'pawn', knight: 'knight', bishop: 'bishop', rook: 'rook', queen: 'queen', king: 'king' };

/** The two sentences at a stop: what the reply does, and the look that would have caught it. */
export function stopWords(fen: string, uci: string, reply: string[], verdict: Verdict): { what: string; check: string; kind: CheckKind; ring: { square: string; from?: string } | null } {
  const me = positionFromFen(fen).turn;
  const afterFen = fenAfter(fen, [uci]);
  let replySan = '';
  try {
    replySan = reply[0] ? sanOf(positionFromFen(afterFen), reply[0]) : '';
  } catch {
    replySan = '';
  }
  if (verdict.mate) {
    return { what: replySan ? `${replySan}, and mate follows.` : 'Mate follows.', check: 'Ask what checks they have after your move.', kind: 'mate', ring: null };
  }
  const c = checkOf(fen, uci, reply, me);
  const piece = c.role ? `your ${ROLE_NAME[c.role]}` : 'material';
  const what = replySan
    ? (c.square && reply[0]!.slice(2, 4) === c.square ? `${replySan} takes ${piece}.` : `${replySan}, and they win ${piece}.`)
    : `They win ${piece}.`;
  const check = c.kind === 'moved' && c.square ? `Ask what can take on ${c.square}.`
    : c.kind === 'attacked' && c.square ? `It was already attacked. Ask what their last move attacks.`
      : 'Ask what they can take or check after your move.';
  return { what, check, kind: c.kind, ring: c.square ? { square: c.square, ...(c.from ? { from: c.from } : {}) } : null };
}

/**
 * Moves that lose material, per 40 of his moves, in rated games of one time class: the number
 * the exercise is meant to move (ADR-086). Counted from each game's best analysis, before and
 * since `since` (the first day of training), and over the last `window` games.
 */
export interface LossRate { games: number; moves: number; losses: number; per40: number | null }
export function lossRate(games: GameRecord[], timeClass: GameRecord['timeClass'], f: { since?: string | null; before?: string | null; last?: number } = {}): LossRate {
  let rows = games.filter((g) => g.rated !== false && g.timeClass === timeClass && g.analysis)
    .filter((g) => (!f.since || g.date >= f.since) && (!f.before || g.date < f.before))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (f.last) rows = rows.slice(-f.last);
  let moves = 0;
  let losses = 0;
  for (const g of rows) {
    moves += g.analysis!.decisions.length;
    losses += g.analysis!.events.filter(isLoss).length;
  }
  return { games: rows.length, moves, losses, per40: moves ? (losses / moves) * 40 : null };
}

export interface PlayoutPick { item: PlayoutItem; game: GameRecord; start: number; level: Level }

/**
 * The day's run (ADR-086): one a day, as the first turn of practice from his games. Nothing when
 * one was already played in practice today, or when no position is left. `today` is the local
 * date (YYYY-MM-DD) and `dayOf` turns an attempt's time into one.
 */
export function playoutForDay(games: GameRecord[], attempts: Attempt[], today: string, dayOf: (ts: number) => string, seed: string): PlayoutPick | null {
  const runs = playoutAttempts(attempts);
  if (runs.some((a) => a.context !== 'review' && dayOf(a.ts) === today)) return null;
  const items = playoutItems(games);
  const item = nextPlayout(items, runs);
  if (!item) return null;
  const game = games.find((g) => g.id === item.gameId);
  if (!game) return null;
  const level = levelOf(runs);
  return { item, game, level, start: startPly(item, level, seed) };
}

/**
 * Moves that lose material, per 40 of his moves, in rated 5- and 10-minute games: the number the
 * play-outs are meant to bring down (ADR-086). The last 20 games beside the ones before them.
 */
export function lossRateLines(games: GameRecord[]): { tc: 'blitz' | 'rapid'; recent: LossRate; before: LossRate }[] {
  return (['blitz', 'rapid'] as const).map((tc) => {
    const recent = lossRate(games, tc, { last: 20 });
    const all = lossRate(games, tc);
    const before: LossRate = { games: all.games - recent.games, moves: all.moves - recent.moves, losses: all.losses - recent.losses, per40: all.moves - recent.moves > 0 ? ((all.losses - recent.losses) / (all.moves - recent.moves)) * 40 : null };
    return { tc, recent, before };
  }).filter((l) => l.recent.games > 0);
}
