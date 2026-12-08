/** A line of moves played through on the board, a move at a time. */
import { parseSan } from 'chessops/san';
import type { Chess } from 'chessops/chess';
import type { Color, Role } from 'chessops/types';
import { makeSquare, makeUci, parseUci } from 'chessops/util';
import { evalText } from '../engine/uci';
import { applyUci, canonicalUci, fenOf, positionFromFen, sanOf } from './rules';

/**
 * A printed line ("12. Nf3 Nc6 13. Bd3" or "12... Nc6 13. Bd3") back into moves from `fen`.
 * Stops at the first move it cannot read: a shorter line is shown rather than a guessed one.
 */
export function ucisOfSanLine(fen: string, sanLine: string): string[] {
  const out: string[] = [];
  let pos;
  try {
    pos = positionFromFen(fen);
  } catch {
    return out;
  }
  for (const token of sanLine.split(/\s+/)) {
    if (!token || /^\d+\.(\.\.)?$/.test(token) || token === '…') continue;
    const move = parseSan(pos, token.replace(/^\d+\.(\.\.)?/, ''));
    if (!move) break;
    out.push(canonicalUci(pos, makeUci(move)));
    pos.play(move);
  }
  return out;
}

/** The position `step` moves into the line, and the move that led to it. */
export function lineAt(fromFen: string, pv: string[], step: number): { fen: string; last: string | null } {
  let fen = fromFen;
  let last: string | null = null;
  try {
    let pos = positionFromFen(fromFen);
    for (const u of pv.slice(0, Math.max(0, step))) {
      pos = applyUci(pos, u);
      fen = fenOf(pos);
      last = u;
    }
  } catch {
    // an illegal move in the line: stay at the last position reached
  }
  return { fen, last };
}

const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
const NAME: Record<Role, string> = { pawn: 'Pawn', knight: 'Knight', bishop: 'Bishop', rook: 'Rook', queen: 'Queen', king: 'King' };
const PROMOTED: Record<string, string> = { queen: 'queens', rook: 'becomes a rook', bishop: 'becomes a bishop', knight: 'becomes a knight' };

/** White's material minus Black's, in points. */
function balance(pos: Chess): number {
  let total = 0;
  for (const [, piece] of pos.board) total += (piece.color === 'white' ? 1 : -1) * VALUE[piece.role];
  return total;
}

export interface Consequence {
  /** How many moves of the line lead to it. */
  ply: number;
  /**
   * How many moves of the line lead to its last change of material (`ply` or later): what is
   * taken after the decisive capture and taken back is part of the line, and a replay does not
   * end in the middle of it.
   */
  settled: number;
  kind: 'mate' | 'material';
  /** The square to mark: where the piece was taken or the pawn promoted, or the mated king. */
  square: string;
  /** The fact, in words. */
  text: string;
}

/**
 * Where a line is decided, so a replay can stop there and show it: checkmate, or the capture
 * or promotion that brings the material to where the line leaves it, one side ahead.
 *
 * It claims nothing when it cannot: a line that stops on a capture (the recapture may be
 * next), an even exchange, or a line with no capture. `beforeFen` is the position before the
 * learner's own move when the line starts after it, so that what that move took is counted.
 * This is a count of material along one continuation, not a judgement of the position.
 *
 * `score` is the engine's number shown beside the line (expected score for `me`). Where it
 * points the other way ("You end 1 point ahead" beside −0.65), the line is not decided by its
 * material and nothing is claimed: the count is true along the moves shown, but the engine
 * sees past them (the owner's flag of 18 November, on 18…Bd5 19.Rhf1 Be6 20.Rde1 Bxa2, level
 * on a deep search). Saying only the capture was not enough: the replay still ended on it, and
 * on 4 December the best move 10.Bxd5 (+2.7 on a deep search) ended on 10…fxg5 with "Bishop
 * taken on g5." and nothing after it, as if it lost a bishop.
 */
export function consequenceOf(fromFen: string, pv: string[], me: Color, beforeFen?: string, score?: number | null): Consequence | null {
  let pos: Chess;
  let start: number;
  try {
    pos = positionFromFen(fromFen);
    start = balance(beforeFen ? positionFromFen(beforeFen) : pos);
  } catch {
    return null;
  }
  let now = balance(pos);
  const changes: { ply: number; square: string; what: string; balance: number }[] = [];
  let played = 0;
  for (const uci of pv) {
    const move = parseUci(uci);
    if (!move || !('from' in move)) break;
    const mover = pos.board.get(move.from);
    const target = pos.board.get(move.to);
    // A pawn that changes file onto an empty square takes en passant: the pawn beside it goes.
    const enPassant = mover?.role === 'pawn' && !target && move.from % 8 !== move.to % 8;
    let next: Chess;
    try {
      next = applyUci(pos, uci);
    } catch {
      break;
    }
    played++;
    if (next.isCheckmate()) {
      const king = next.board.kingOf(next.turn);
      return king === undefined ? null : { ply: played, settled: played, kind: 'mate', square: makeSquare(king), text: 'Checkmate.' };
    }
    const after = balance(next);
    if (after !== now) {
      const to = makeSquare(move.to);
      const what = target
        ? `${NAME[target.role]} taken on ${to}`
        : enPassant
          ? `Pawn taken on ${makeSquare((move.from - (move.from % 8)) + (move.to % 8))}`
          : `The pawn ${PROMOTED[move.promotion ?? 'queen']} on ${to}`;
      changes.push({ ply: played, square: to, what, balance: after });
    }
    now = after;
    pos = next;
  }
  // Nothing changed hands, or the line stops on a capture (the recapture may be next).
  const final = changes[changes.length - 1];
  if (!final || final.ply >= played) return null;
  const net = (now - start) * (me === 'white' ? 1 : -1);
  if (net === 0) return null;
  // The decisive capture is the first one that brings the material to where it ends; what
  // follows it evens out. The note is said there, and the line runs on to its last change of
  // material (`settled`; see replaySpan).
  const it = changes.find((c) => c.balance === now)!;
  const points = Math.abs(net);
  const shown = score === undefined || score === null ? null : evalText(score);
  const against = shown !== null && shown !== '0.00' && (net > 0 ? shown.startsWith('−') : shown.startsWith('+'));
  if (against) return null;
  return { ply: it.ply, settled: final.ply, kind: 'material', square: it.square, text: `${it.what}. You end ${points} point${points === 1 ? '' : 's'} ${net > 0 ? 'ahead' : 'behind'}.` };
}


/**
 * How many moves of a line can be stepped through (`shown`), and where a replay "to where it
 * is decided" comes to rest (`stop`). A line that is decided ends there, unless `least` asks
 * for more: after a wrong puzzle move the engine's answer is always shown, also when the wrong
 * move itself took something and kept it. Such a line is "decided" on the learner's own move,
 * and stopping there showed no answer at all. `cap` limits a line that is not decided.
 *
 * Where material still changes hands after the decisive capture (`settledPly`, its last
 * change), the line goes on to the move after that change: ending on the decisive capture
 * left the board in the middle of an exchange (owner's flag of 4 December: 4…fxe4 forks a
 * bishop and a knight, and 5.d5 exd3 6.dxc6 e4 could not be stepped to).
 */
export function replaySpan(x: { length: number; decidedPly: number | null; settledPly?: number | null; stopThere: boolean; least: number; cap: number }): { shown: number; stop: number } {
  const least = Math.min(x.least, x.length);
  if (x.decidedPly !== null) {
    const through = x.settledPly != null && x.settledPly > x.decidedPly ? Math.min(x.length, x.settledPly + 1) : x.decidedPly;
    const shown = x.stopThere ? Math.max(through, least) : x.length;
    return { shown, stop: Math.min(Math.max(x.decidedPly, least), shown) };
  }
  const shown = x.stopThere ? Math.min(x.length, x.cap) : x.length;
  return { shown, stop: least > 0 ? Math.min(least, shown) : shown };
}

/**
 * Whose move a line starts with: the learner's just now, his in the game, or the engine's
 * first choice. 'other' is one of the engine's next choices, shown under those three.
 */
export type Who = 'you' | 'game' | 'best' | 'other';

export interface Candidate {
  who: Who;
  uci: string;
  /** Expected score (0-100) for the learner after this move; null when it is not known. */
  score: number | null;
  /** What follows the move; null when it has not been searched yet. */
  pv: string[] | null;
  /** Shown instead of the usual name ("Solution" for a puzzle's move). */
  label?: string;
}

/** One move from a position and what follows it, with everyone who played it. */
export interface MoveLine {
  /** Which colour it carries: the engine's when it is the best move, else the learner's own, else the game's. */
  kind: Who;
  who: Who[];
  label: string;
  uci: string;
  san: string;
  score: number | null;
  pv: string[] | null;
}

const WHO_ORDER: Who[] = ['you', 'game', 'best'];
const WHO_NAME: Record<Who, string> = { you: 'You', game: 'Game', best: 'Best', other: 'Other' };

/**
 * The moves to compare after an answer, always in the order you, game, best. The same move
 * played by two of them is one line carrying both names ("You · Game"), so that "what I
 * played is what I played in the game" is seen and not said. A move that cannot be played in
 * the position is left out.
 */
export function mergeLines(fen: string, candidates: Candidate[]): MoveLine[] {
  let pos: Chess;
  try {
    pos = positionFromFen(fen);
  } catch {
    return [];
  }
  const out: (MoveLine & { labels: string[] })[] = [];
  for (const who of WHO_ORDER) {
    const c = candidates.find((x) => x.who === who);
    if (!c) continue;
    let canon: string;
    let san: string;
    try {
      canon = canonicalUci(pos, c.uci);
      san = sanOf(pos, canon);
    } catch {
      continue;
    }
    const same = out.find((l) => l.uci === canon);
    if (!same) {
      out.push({ kind: who, who: [who], label: '', labels: [c.label ?? WHO_NAME[who]], uci: canon, san, score: c.score, pv: c.pv });
      continue;
    }
    same.who.push(who);
    same.labels.push(c.label ?? WHO_NAME[who]);
    // The engine's own figures stand for a move it also chose; a searched line stands over none.
    if (who === 'best') {
      same.kind = 'best';
      if (c.score !== null) same.score = c.score;
    } else if (same.score === null) same.score = c.score;
    if (!same.pv?.length && c.pv) same.pv = c.pv;
  }
  return out.map(({ labels, ...l }) => ({ ...l, label: labels.join(' · ') }));
}

/** A line as it is written: each move in notation with its number ("18." before White's, "18…" where Black starts). */
export function numberedSans(fen: string, pv: string[]): { san: string; no: string | null }[] {
  const out: { san: string; no: string | null }[] = [];
  let pos: Chess;
  try {
    pos = positionFromFen(fen);
  } catch {
    return out;
  }
  for (const uci of pv) {
    const white = pos.turn === 'white';
    const no = white ? `${pos.fullmoves}.` : out.length === 0 ? `${pos.fullmoves}…` : null;
    let san: string;
    try {
      san = sanOf(pos, uci);
      pos = applyUci(pos, uci);
    } catch {
      break;
    }
    out.push({ san, no });
  }
  return out;
}

/** One of the engine's lines from a position, as src/engine/interactive.ts gives them. */
export interface SearchedLine {
  uci: string;
  /** Expected score (0-100) for the side to move. */
  wp: number;
  pv: string[];
  mate: number | null;
}

/**
 * The engine's other choices in a position, to set under the moves already compared: its
 * lines in its own order, without the moves that are already shown (`taken`, canonical).
 * They carry no rank: the compared moves may have been measured by another search, and two
 * searches need not agree on an order. The numbers say how they stand.
 */
export function otherMoves(fen: string, searched: SearchedLine[], taken: string[], max = 3): MoveLine[] {
  let pos: Chess;
  try {
    pos = positionFromFen(fen);
  } catch {
    return [];
  }
  const out: MoveLine[] = [];
  for (const l of searched) {
    if (out.length >= max) break;
    let canon: string;
    let san: string;
    try {
      canon = canonicalUci(pos, l.uci);
      san = sanOf(pos, canon);
    } catch {
      continue;
    }
    if (taken.includes(canon) || out.some((o) => o.uci === canon)) continue;
    out.push({ kind: 'other', who: ['other'], label: WHO_NAME.other, uci: canon, san, score: l.wp, pv: l.pv.slice(1, 11) });
  }
  return out;
}

/** Under this many points of expected score apart, two moves are rated the same ("good"); see GRADE_BANDS in src/games/ownmove.ts. */
export const ABOUT_EQUAL = 5;
/** From this many points below the first choice a move would be rated a blunder. */
export const STANDS_OUT = 20;

/**
 * How the engine's other choices stand against its first, in two words, to head the row they
 * are shown in: "About as good" when the rating bands would not tell any of them from the
 * first choice, "Much worse" when every one of them would be rated a blunder beside it, and
 * plain "Others" for anything between or mixed. This is what answers "why is that the best
 * move": often it is not much better than three others, and sometimes nothing else works.
 * `searched` is one search of the position, best first; `shown` are the moves in the row.
 * A statement about the engine's numbers, which stand beside it, and nothing more.
 */
export function othersLabel(searched: SearchedLine[], shown: { score: number | null }[]): 'About as good' | 'Much worse' | 'Others' {
  const best = searched[0];
  if (!best || shown.length === 0 || shown.some((o) => o.score === null)) return 'Others';
  const gaps = shown.map((o) => best.wp - o.score!);
  if (gaps.every((g) => g >= STANDS_OUT)) return 'Much worse';
  // A forced mate and a large advantage are the same expected score; they are not as good as each other.
  const mating = best.mate !== null && best.mate > 0;
  if (!mating && gaps.every((g) => g < ABOUT_EQUAL)) return 'About as good';
  return 'Others';
}

/**
 * What a move made by hand on a result does (owner request, 2026-11-17; ADR-055). Once a
 * position is answered the board is live wherever it stands, for whichever side is to move:
 *   'on'    the move is the one the line on the board goes on with: one step on, nothing new;
 *   'line'  made in the position asked, it is the first move of a line already shown (a chip
 *           or one of the engine's other choices): that line is opened, as its chip would;
 *   'try'   anything else: a line of its own, the moves that led here and then this one, for
 *           the engine to answer.
 * `played` are the moves from the position asked to where the board stands, `next` the move
 * the line on the board goes on with (null at its end or with no line), `firsts` the first
 * moves of the lines shown (canonical). Null when the move cannot be played there.
 */
export type Branch = { kind: 'on' } | { kind: 'line'; index: number } | { kind: 'try'; path: string[] };

export function branchOf(start: string, played: string[], raw: string, next: string | null, firsts: string[]): Branch | null {
  let pos: Chess;
  let uci: string;
  try {
    pos = positionFromFen(start);
    for (const u of played) pos = applyUci(pos, u);
    uci = canonicalUci(pos, raw);
  } catch {
    return null;
  }
  if (next) {
    try {
      if (canonicalUci(pos, next) === uci) return { kind: 'on' };
    } catch {
      // a line whose next move cannot be played does not go on: the move is a try
    }
  }
  if (played.length === 0) {
    const index = firsts.indexOf(uci);
    if (index >= 0) return { kind: 'line', index };
  }
  return { kind: 'try', path: [...played, uci] };
}

/**
 * What the position after a tried line is worth to the learner (0-100), from the engine's
 * expected score for the side to move there (`wp`, null with no answer). A game that is over
 * needs no engine: mate is all or nothing, any other end is a draw.
 */
export function triedScore(start: string, path: string[], me: Color, wp: number | null): { over: boolean; score: number | null } {
  let pos: Chess;
  try {
    pos = positionFromFen(start);
    for (const u of path) pos = applyUci(pos, u);
  } catch {
    return { over: false, score: null };
  }
  if (pos.isEnd()) return { over: true, score: pos.isCheckmate() ? (pos.turn === me ? 0 : 100) : 50 };
  return { over: false, score: wp === null ? null : pos.turn === me ? wp : 100 - wp };
}

/**
 * A tried move as its chip names it: the move, and its number when it was not made in the
 * position asked ("11." for White's, "11…" for Black's). Beside the compared moves, which are
 * all moves from the position asked, a bare "a3" would read as one more of those.
 */
export function triedMove(start: string, path: string[]): { san: string; no: string | null } | null {
  try {
    let pos = positionFromFen(start);
    for (const u of path.slice(0, -1)) pos = applyUci(pos, u);
    const last = path[path.length - 1];
    if (!last) return null;
    return { san: sanOf(pos, last), no: path.length > 1 ? `${pos.fullmoves}${pos.turn === 'white' ? '.' : '…'}` : null };
  } catch {
    return null;
  }
}
