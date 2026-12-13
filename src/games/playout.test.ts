import { describe, expect, it } from 'vitest';
import { fenAfter } from '../chess/rules';
import type { Attempt } from '../db/types';
import {
  checkOf, fenAtPly, isPlayoutId, levelOf, lossRate, nextPlayout, orderItems, parsePlayoutId, playoutForDay, playoutId, playoutItems,
  type PlayoutItem, startOf, startPly, stopWords, verdictFromGame, verdictFromSearch,
} from './playout';
import type { GameEvent, GameRecord } from './types';

// 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Bxf7+?? Kxf7, then quiet knight moves to the end.
const TRAP = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'c4f7', 'e8f7'];

function lossEvent(): GameEvent {
  return {
    ply: 6, fen: fenAtPly({ moves: TRAP }, 6), played: 'c4f7', playedSan: 'Bxf7+', best: 'e1g1', bestSan: 'O-O', bestLine: 'O-O', bestWp: 55, secondWp: 54,
    playedWp: 20, loss: 35, clock: null, opportunity: null, missed: false, majorError: true, errorLabel: 'loses-material', refutation: 'Kxf7', drill: false,
  } as unknown as GameEvent;
}

function game(id: string, over: Partial<GameRecord> = {}): GameRecord {
  // Every one of his (White's) moves is a decision; only ply 6 lost anything.
  const moves = [...TRAP, 'b1c3', 'f7g8', 'c3b1', 'g8f7', 'b1c3', 'f7g8', 'c3b1', 'g8f7', 'b1c3', 'f7g8', 'c3b1', 'g8f7', 'b1c3', 'f7g8', 'c3b1', 'g8f7', 'b1c3', 'f7g8', 'c3b1', 'g8f7'];
  const plies = moves.map((_, i) => i).filter((i) => i % 2 === 0);
  return {
    id, source: 'chess.com', url: null, date: '2026-12-01', endDate: '2026-12-01', endTime: null, timeControl: '300', timeClass: 'blitz', color: 'white', rated: true,
    result: 'loss', termination: null, playerRating: 1, opponentRating: 1, opponent: 'x', moves, clocks: null, importedAt: 0, updatedAt: 0, analysisKey: 'k',
    analysis: {
      decisions: plies.map((p) => [p, p === 6 ? 35 : 0, null]),
      events: [lossEvent()],
      facts: plies.map((p) => (p === 6 ? { ply: p, wp: 55, played: -2, best: 0 } : { ply: p, wp: 40, played: 0, best: 0 })),
    },
    ...over,
  } as unknown as GameRecord;
}

const attempt = (over: Partial<Attempt>): Attempt => ({
  uuid: Math.random().toString(36), sessionId: null, context: 'apply', exerciseId: 'playout:g:6', exerciseKind: 'playout', contentVersion: 'playout-v1', conceptId: null,
  themes: [], rating: null, ts: 0, elapsedMs: 0, firstMove: null, played: [], mistakes: 0, hints: 0, outcome: 'success', acceptedAlternative: false, ...over,
} as unknown as Attempt);

describe('ids', () => {
  it('round-trips a game id with colons in it', () => {
    const id = playoutId('chess.com:123', 14);
    expect(isPlayoutId(id)).toBe(true);
    expect(parsePlayoutId(id)).toEqual({ gameId: 'chess.com:123', ply: 14 });
    expect(isPlayoutId('pos:x')).toBe(false);
  });
});

describe('the look that would have caught it', () => {
  it('the piece just moved, taken at once: "what can take on f7"', () => {
    const fen = fenAtPly({ moves: TRAP }, 6);
    const c = checkOf(fen, 'c4f7', ['e8f7'], 'white');
    expect(c).toMatchObject({ kind: 'moved', square: 'f7', role: 'bishop', from: 'e8' });
    const w = stopWords(fen, 'c4f7', ['e8f7'], { unsafe: true, mate: false });
    expect(w.what).toBe('Kxf7 takes your bishop.');
    expect(w.check).toBe('Ask what can take on f7.');
    expect(w.ring).toEqual({ square: 'f7', from: 'e8' });
  });

  it('a piece already attacked and left there: "what does their last move attack"', () => {
    // 1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.d3?? axb5
    const fen = fenAtPly({ moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6'] }, 6);
    const c = checkOf(fen, 'd2d3', ['a6b5'], 'white');
    expect(c).toMatchObject({ kind: 'attacked', square: 'b5', role: 'bishop', from: 'a6' });
    expect(stopWords(fen, 'd2d3', ['a6b5'], { unsafe: true, mate: false }).check).toBe('It was already attacked. Ask what their last move attacks.');
  });

  it('a short mate allowed is named as such', () => {
    // 1.f3 e5 2.g4?? Qh4#
    const fen = fenAtPly({ moves: ['f2f3', 'e7e5'] }, 2);
    const w = stopWords(fen, 'g2g4', ['d8h4'], { unsafe: true, mate: true });
    expect(w).toMatchObject({ kind: 'mate', what: 'Qh4#, and mate follows.', check: 'Ask what checks they have after your move.' });
  });
});

describe('which positions are used', () => {
  it('each loss of material from his third move on, and one clean stretch a game', () => {
    const items = playoutItems([game('g')]);
    expect(items.filter((i) => i.kind === 'loss').map((i) => [i.anchorPly, i.check])).toEqual([[6, 'moved']]);
    const clean = items.filter((i) => i.kind === 'clean');
    expect(clean).toHaveLength(1);
    expect(clean[0]!.anchorPly).toBeGreaterThanOrEqual(8); // never the losing move inside it
  });

  it('unrated, bullet and unanalysed games give nothing', () => {
    expect(playoutItems([game('u', { rated: false }), game('b', { timeClass: 'bullet' }), game('n', { analysis: null })])).toEqual([]);
  });

  it('5-minute games first, newest first, one from each game before a second from any', () => {
    const it = (id: string, gameId: string, tc: 'blitz' | 'rapid', date: string, ply: number): PlayoutItem => ({ id, gameId, anchorPly: ply, kind: 'loss', check: 'moved', timeClass: tc, date, color: 'white' });
    const order = orderItems([it('r', 'R', 'rapid', '2026-12-09', 10), it('a1', 'A', 'blitz', '2026-12-01', 30), it('a2', 'A', 'blitz', '2026-12-01', 20), it('b', 'B', 'blitz', '2026-11-20', 12)]).map((i) => i.id);
    expect(order).toEqual(['a1', 'b', 'r', 'a2']);
  });

  it('two in three runs from a loss, then one from a clean stretch', () => {
    const items = playoutItems([game('g'), game('h', { date: '2026-11-30' })]);
    const first = nextPlayout(items, []);
    expect(first?.kind).toBe('loss');
    const second = nextPlayout(items, [attempt({ exerciseId: first!.id })]);
    expect(second?.kind).toBe('loss');
    const third = nextPlayout(items, [attempt({ exerciseId: first!.id }), attempt({ exerciseId: second!.id })]);
    expect(third?.kind).toBe('clean');
  });
});

describe('where a run starts', () => {
  const loss: PlayoutItem = { id: 'playout:g:30', gameId: 'g', anchorPly: 30, kind: 'loss', check: 'moved', timeClass: 'blitz', date: '2026-12-01', color: 'white' };
  it('one to four of his moves before the loss, never on the losing move itself', () => {
    const starts = new Set(Array.from({ length: 50 }, (_, i) => startPly(loss, 'normal', `s${i}`)));
    for (const s of starts) expect([22, 24, 26, 28]).toContain(s);
    expect(starts.size).toBeGreaterThan(1);
    expect(startPly(loss, 'near', 'x')).toBe(28);
    for (let i = 0; i < 20; i++) expect([20, 22, 24]).toContain(startPly(loss, 'far', `f${i}`));
  });
  it('in review, a move earlier than the last time, and never before his third move', () => {
    expect(startPly(loss, 'normal', '', 26)).toBe(24);
    expect(startPly({ ...loss, anchorPly: 6 }, 'normal', '', 4)).toBe(4);
    expect(startOf({ themes: ['playout', 'start:26'] })).toBe(26);
  });
  it('the level follows his last ten first runs', () => {
    const runs = (pass: number, n: number) => Array.from({ length: n }, (_, i) => attempt({ ts: i, exerciseId: `playout:g:${i}`, outcome: i < pass ? 'success' : 'fail' }));
    expect(levelOf(runs(4, 4))).toBe('normal'); // too few to judge
    expect(levelOf(runs(8, 10))).toBe('far');
    expect(levelOf(runs(3, 10))).toBe('near');
    expect(levelOf(runs(6, 10))).toBe('normal');
  });
});

describe('the day’s run', () => {
  it('once a day in practice; review runs do not use it up', () => {
    const day = (ts: number) => (ts < 1000 ? '2026-12-12' : '2026-12-13');
    expect(playoutForDay([game('g')], [], '2026-12-13', day, 's')?.item.kind).toBe('loss');
    expect(playoutForDay([game('g')], [attempt({ ts: 2000 })], '2026-12-13', day, 's')).toBeNull();
    expect(playoutForDay([game('g')], [attempt({ ts: 2000, context: 'review' })], '2026-12-13', day, 's')).not.toBeNull();
    expect(playoutForDay([game('g')], [attempt({ ts: 10 })], '2026-12-13', day, 's')).not.toBeNull();
  });
});

describe('what counts as safe', () => {
  it('the game’s own record: the losing move is unsafe, the others safe', () => {
    const g = game('g');
    expect(verdictFromGame(g, 6)).toEqual({ unsafe: true, mate: false });
    expect(verdictFromGame(g, 10)).toEqual({ unsafe: false, mate: false });
    expect(verdictFromGame(g, 7)).toBeNull(); // not his move
  });

  it('off the game, the phone’s searches: a piece left to be taken is unsafe, a quiet move safe', () => {
    const fen = fenAtPly({ moves: TRAP }, 6);
    const best = { wp: 55, pv: ['e1g1', 'f8c5', 'd2d3', 'd7d6', 'b1c3', 'h7h6'], mate: null };
    // After Bxf7+ Kxf7 Black is a bishop up for a pawn: White's expected score falls to 20.
    expect(verdictFromSearch(fen, 'c4f7', best, { wp: 80, pv: ['e8f7', 'd2d3', 'd7d6', 'b1c3', 'h7h6', 'e1g1'], mate: null })).toEqual({ unsafe: true, mate: false });
    // Castling: nothing changes.
    // A line too short to show the exchange is over proves nothing, as in the game analysis.
    expect(verdictFromSearch(fen, 'c4f7', best, { wp: 80, pv: ['e8f7'], mate: null }).unsafe).toBe(false);
    expect(verdictFromSearch(fen, 'e1g1', best, { wp: 45, pv: ['f8c5', 'd2d3', 'd7d6', 'b1c3', 'h7h6', 'a2a3'], mate: null })).toEqual({ unsafe: false, mate: false });
  });

  it('allowing a mate in one is unsafe', () => {
    const fen = fenAtPly({ moves: ['f2f3', 'e7e5'] }, 2);
    const v = verdictFromSearch(fen, 'g2g4', { wp: 45, pv: ['g1h3'], mate: null }, { wp: 100, pv: ['d8h4'], mate: 1 });
    expect(v).toEqual({ unsafe: true, mate: true });
    expect(fenAfter(fen, ['g2g4'])).toContain(' b ');
  });
});

describe('the measure', () => {
  it('moves that lose material per 40 of his moves, by time control, over the last games', () => {
    const r = lossRate([game('g'), game('h', { date: '2026-11-01' })], 'blitz');
    expect(r).toMatchObject({ games: 2, moves: 28, losses: 2 });
    expect(r.per40).toBeCloseTo((2 / 28) * 40);
    expect(lossRate([game('g'), game('h', { date: '2026-11-01' })], 'blitz', { last: 1 }).games).toBe(1);
    expect(lossRate([game('g')], 'rapid').per40).toBeNull();
  });
});
