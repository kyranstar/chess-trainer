import { describe, expect, it } from 'vitest';
import { fenAfter, positionKey } from '../chess/rules';
import type { Attempt } from '../db/types';
import type { GameRecord } from '../games/types';
import { type OpeningBook, START_FEN } from './repertoire';
import {
  bandsFrom, bookLoss, earlyError, earlyErrorLines, fenOfLine, followsGame, isOrunId, movesText, openingRunForDay, opponentMove, orunId, parseOrunId,
  runTargets, searchLoss,
} from './run';

const key = (ucis: string[]) => positionKey(fenAfter(START_FEN, ucis));
const mv = (uci: string, san: string, n: [number, number], wp?: number) => ({ uci, san, n, wp });
const pos = (moves: ReturnType<typeof mv>[], bestWp?: number, bestSan?: string) => ({ n: [moves.reduce((t, m) => t + m.n[0]!, 0), moves.reduce((t, m) => t + m.n[1]!, 0)], moves, bestWp, bestSan });
const PREFIX = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
const book: OpeningBook = {
  manifest: { id: 'openings-lichess', version: 't', bands: [0, 1000], source: { month: 't', license: 'CC0-1.0', url: '' }, games: { used: 1000 }, filters: {} },
  positions: {
    // After 3.Bc4: ...Nf6 60, ...Bc5 39, ...a6 1 (under 3%: never drawn).
    [key([...PREFIX, 'f1c4'])]: pos([mv('g8f6', 'Nf6', [30, 30]), mv('f8c5', 'Bc5', [20, 19]), mv('a7a6', 'a6', [1, 0])]),
    // After 3.Bc4 Nf6: 4.d3 sound, 4.Ng5 sound, 4.Qe2 weak.
    [key([...PREFIX, 'f1c4', 'g8f6'])]: pos([mv('d2d3', 'd3', [50, 50], 52), mv('f3g5', 'Ng5', [30, 30], 50), mv('d1e2', 'Qe2', [5, 5], 30)], 52, 'd3'),
  },
};

// 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 d5 5.exd5 Na5 6.d3 h6: his moves are the even plies.
const LINE = [...PREFIX, 'f1c4', 'g8f6', 'f3g5', 'd7d5', 'e4d5', 'c6a5', 'd2d3', 'h7h6', 'g5f3', 'e5e4'];
let n = 0;
/** A White game in the line; `errAt` is the ply of a big error (or none). */
function game(errAt: number | null, over: Partial<GameRecord> = {}): GameRecord {
  n += 1;
  const plies = LINE.map((_, i) => i).filter((i) => i % 2 === 0);
  return {
    id: `g${n}`, date: `2026-11-${String(n).padStart(2, '0')}`, endTime: null, timeClass: 'blitz', color: 'white', rated: true, moves: LINE, majorLoss: 20,
    analysis: { decisions: plies.map((p) => [p, p === errAt ? 30 : 0, null]), events: [], facts: [] },
    ...over,
  } as unknown as GameRecord;
}
const attempt = (over: Partial<Attempt>): Attempt => ({
  uuid: Math.random().toString(36), sessionId: null, context: 'apply', exerciseId: 'orun:white:', exerciseKind: 'opening-run', contentVersion: 'opening-run-v1', conceptId: null,
  themes: [], rating: null, ts: 0, elapsedMs: 0, firstMove: null, played: [], mistakes: 0, hints: 0, outcome: 'success', acceptedAlternative: false, ...over,
} as unknown as Attempt);
const day = (ts: number) => new Date(ts).toISOString().slice(0, 10);

describe('which games went wrong early', () => {
  it('finds his first big error by move 10, and nothing after it', () => {
    expect(earlyError(game(6))).toBe(6);
    expect(earlyError(game(null))).toBeNull();
    // His move 11 (ply 20) is past move 10.
    expect(earlyError(game(20, { moves: [...LINE, ...LINE.slice(0, 10)], analysis: { decisions: [[20, 30, null]], events: [], facts: [] } } as Partial<GameRecord>))).toBeNull();
  });

  it('takes an analysed big-error event as a big error too', () => {
    const g = game(null, { analysis: { decisions: [[8, 5, null]], events: [{ ply: 8, majorError: true }], facts: [] } } as unknown as Partial<GameRecord>);
    expect(earlyError(g)).toBe(8);
  });
});

describe('the lines to train', () => {
  it('keeps a line with enough games and enough early errors, most errors first', () => {
    const white = [game(6), game(8), game(null), game(4), game(null)];
    const black = [1, 2, 3, 4].map(() => game(null, { color: 'black' }));
    const few = [game(6, { moves: ['d2d4', 'd7d5', 'c2c4', 'e7e6'] })];
    const daily = [game(6, { timeClass: 'daily' } as Partial<GameRecord>)];
    const t = runTargets([...white, ...black, ...few, ...daily]);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ side: 'white', prefix: PREFIX });
    expect(t[0]!.games).toHaveLength(5);
    expect(t[0]!.early).toHaveLength(3);
    expect(movesText(t[0]!.prefix)).toBe('1.e4 e5 2.Nf3 Nc6');
    expect(earlyErrorLines([...white, ...black])[0]).toMatchObject({ recent: { games: 5, early: 3 }, before: { games: 0, early: 0 } });
  });

  it('writes moves from the middle of a game', () => {
    expect(movesText(['g8f6', 'f3g5'], 5, fenOfLine([...PREFIX, 'f1c4']))).toBe('3...Nf6 4.Ng5');
  });
});

describe("the other side's moves", () => {
  const bands = bandsFrom(book, 0);
  it('replays the script while he follows it', () => {
    const script = { kind: 'game' as const, gameId: 'g', moves: LINE.slice(0, 8) };
    expect(opponentMove(book, bands, script, LINE.slice(0, 5), 's')).toBe('g8f6');
    expect(opponentMove(book, bands, script, LINE.slice(0, 7), 's')).toBe('d7d5');
  });

  it('draws from the statistics once he leaves it, never a move under 3%', () => {
    const script = { kind: 'level' as const, prefix: PREFIX };
    const seen = new Set<string | null>();
    for (let i = 0; i < 60; i += 1) seen.add(opponentMove(book, bands, script, [...PREFIX, 'f1c4'], `s${i}`));
    expect(seen).toEqual(new Set(['g8f6', 'f8c5']));
  });

  it('leaves it to the engine where the statistics have nothing', () => {
    expect(opponentMove(book, bands, { kind: 'level', prefix: PREFIX }, [...PREFIX, 'f1b5'], 's')).toBeNull();
    expect(opponentMove(null, bands, { kind: 'level', prefix: PREFIX }, [...PREFIX, 'f1c4'], 's')).toBeNull();
  });
});

describe('judging his move', () => {
  const at = fenOfLine([...PREFIX, 'f1c4', 'g8f6']);
  it('uses the statistics when they hold both values', () => {
    expect(bookLoss(book, at, 'd2d3')).toBe(0);
    expect(bookLoss(book, at, 'f3g5')).toBe(2);
    expect(bookLoss(book, at, 'd1e2')).toBe(22);
    expect(bookLoss(book, at, 'b1c3')).toBeNull();
  });

  it('uses two searches otherwise', () => {
    expect(searchLoss(at, 'd2d3', { wp: 52 }, { wp: 50 })).toBe(2);
    expect(searchLoss(at, 'd1e2', { wp: 52 }, { wp: 75 })).toBe(27);
    // Mate in one is no loss.
    const mate = fenOfLine(['f2f3', 'e7e5', 'g2g4']);
    expect(searchLoss(mate, 'd8h4', { wp: 100 }, null)).toBe(0);
  });

  it('knows when his move replays his game, so its analysis can judge it', () => {
    const g = game(6);
    expect(followsGame(g, LINE.slice(0, 6), 'f3g5')).toBe(true);
    expect(followsGame(g, LINE.slice(0, 6), 'd2d3')).toBe(false);
    expect(followsGame(g, ['d2d4'], 'e7e5')).toBe(false);
  });
});

describe('ids', () => {
  it('round-trips the side and the line', () => {
    const id = orunId('white', LINE.slice(0, 6));
    expect(isOrunId(id)).toBe(true);
    expect(parseOrunId(id)).toEqual({ side: 'white', line: LINE.slice(0, 6) });
    expect(parseOrunId(orunId('black', []))).toEqual({ side: 'black', line: [] });
    expect(parseOrunId('orun:white:e2e4;x')).toBeNull();
  });
});

describe('the run of the day', () => {
  const games = [game(6), game(8), game(null), game(4), game(null)];
  const today = '2026-12-13';
  const now = Date.parse('2026-12-13T15:00:00Z');

  it('starts with his newest game that went wrong early, up to the error', () => {
    const p = openingRunForDay(games, [], today, day, 's')!;
    expect(p.side).toBe('white');
    expect(p.script).toEqual({ kind: 'game', gameId: games[3]!.id, moves: LINE.slice(0, 4) });
  });

  it('is once a day in practice, review runs aside', () => {
    expect(openingRunForDay(games, [attempt({ ts: now, themes: ['source:game'] })], today, day, 's')).toBeNull();
    expect(openingRunForDay(games, [attempt({ ts: now, context: 'review' })], today, day, 's')).not.toBeNull();
  });

  it('takes turns between his games and players at his level, each game once', () => {
    const y = Date.parse('2026-12-12T15:00:00Z');
    const afterGame = openingRunForDay(games, [attempt({ ts: y, themes: ['source:game', `game:${games[3]!.id}`] })], today, day, 's')!;
    expect(afterGame.script).toEqual({ kind: 'level', prefix: PREFIX });
    const afterBoth = openingRunForDay(games, [
      attempt({ ts: y - 864e5, themes: ['source:game', `game:${games[3]!.id}`] }),
      attempt({ ts: y, themes: ['source:level'] }),
    ], today, day, 's')!;
    expect(afterBoth.script).toMatchObject({ kind: 'game', gameId: games[1]!.id });
  });

  it('has nothing when no line went wrong often enough', () => {
    expect(openingRunForDay([game(null), game(null), game(null), game(6)], [], today, day, 's')).toBeNull();
  });
});
