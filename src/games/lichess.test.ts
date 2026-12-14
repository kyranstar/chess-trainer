import { afterEach, describe, expect, it } from 'vitest';
import { deleteDb, getMeta, openDb, setMeta, type TrainerDB } from '../db/db';
import { syncIfDue } from './autosync';
import type { SyncFetch } from './chesscom';
import { endOf } from '../progress/deep';
import { convertLichessGame, lichessName, OVERLAP_MS, syncLichess, terminationText, type TextFetch } from './lichess';
import { linkedAccount, storedName } from './site';
import type { GameRecord } from './types';

const ME = 'Fixture_Learner';
const names: string[] = [];
function fresh(): TrainerDB {
  const n = `li-${names.length}-${Math.random().toString(36).slice(2)}`;
  names.push(n);
  return openDb(n);
}
afterEach(async () => {
  for (const n of names.splice(0)) await deleteDb(n);
});

const PGN = (white: string, black: string, result: string) => `[Event "Rated blitz game"]
[Site "https://lichess.org/abcd1234"]
[White "${white}"]
[Black "${black}"]
[Result "${result}"]
[Variant "Standard"]
[TimeControl "180+2"]

1. e4 { [%clk 0:03:00] } e5 { [%clk 0:03:00] } 2. Qh5 { [%clk 0:02:58] } Nc6 { [%clk 0:02:57] } 3. Bc4 { [%clk 0:02:55] } Nf6 { [%clk 0:02:50] } 4. Qxf7# { [%clk 0:02:54] } ${result}`;

function lichessGame(over: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'abcd1234',
    rated: true,
    variant: 'standard',
    speed: 'blitz',
    createdAt: Date.UTC(2026, 10, 20, 23, 0),
    lastMoveAt: Date.UTC(2026, 10, 20, 23, 6),
    status: 'mate',
    winner: 'white',
    players: { white: { user: { name: ME, id: 'fixture_learner' }, rating: 1500 }, black: { user: { name: 'Opponent_One', id: 'opponent_one' }, rating: 1480 } },
    clock: { initial: 180, increment: 2, totalTime: 260 },
    pgn: PGN(ME, 'Opponent_One', '1-0'),
    ...over,
  };
}

const USER = { id: 'fixture_learner', username: ME, perfs: { blitz: { rating: 1512, games: 300 }, rapid: { rating: 1600, games: 20 }, bullet: { rating: 1400, games: 0 }, correspondence: { rating: 1700, games: 3 } } };

/** A fake Lichess: the account, then the games as JSON lines; records every request and fails on overlap. */
function fakeLichess(games: unknown[], opts: { status?: number; userStatus?: number } = {}) {
  const calls: { url: string; accept: string }[] = [];
  let inFlight = 0;
  const fetcher: TextFetch = async (url, accept) => {
    if (inFlight) throw new Error('requests must be serial');
    inFlight++;
    try {
      calls.push({ url, accept });
      await new Promise((r) => setTimeout(r, 1));
      if (url.includes('/api/user/')) return opts.userStatus ? { status: opts.userStatus, text: '' } : { status: 200, text: JSON.stringify(USER) };
      if (opts.status) return { status: opts.status, text: '' };
      return { status: 200, text: games.map((g) => JSON.stringify(g)).join('\n') + '\n' };
    } finally {
      inFlight--;
    }
  };
  return { fetcher, calls };
}

describe('the stored account', () => {
  it('tells the two sites apart in one value', () => {
    expect(linkedAccount('hikaru')).toEqual({ site: 'chess.com', name: 'hikaru' });
    expect(linkedAccount(storedName('lichess', ' DrNykterstein '))).toEqual({ site: 'lichess', name: 'DrNykterstein' });
    expect(linkedAccount('')).toBeNull();
    expect(linkedAccount('lichess:')).toBeNull();
    expect(linkedAccount(undefined)).toBeNull();
  });

  it('reads a name typed, with an @, or as the profile address', () => {
    expect(lichessName(' Fixture_Learner ')).toBe('Fixture_Learner');
    expect(lichessName('@Fixture_Learner')).toBe('Fixture_Learner');
    expect(lichessName('https://lichess.org/@/Fixture_Learner/all')).toBe('Fixture_Learner');
  });
});

describe('a Lichess game', () => {
  it('becomes a game record like a Chess.com one', async () => {
    const { game } = await convertLichessGame(lichessGame(), ME.toLowerCase());
    expect(game).toMatchObject({
      source: 'lichess', url: 'https://lichess.org/abcd1234', date: '2026-11-20', timeControl: '180+2', timeClass: 'blitz', color: 'white', result: 'win',
      termination: 'Fixture_Learner won by checkmate', playerRating: 1500, opponentRating: 1480, opponent: 'Opponent_One', rated: true,
    });
    expect(game!.moves).toEqual(['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7']);
    expect(game!.clocks).toEqual([180, 180, 178, 177, 175, 170, 174]);
    expect(game!.id).toMatch(/^[0-9a-f]{16}$/);
  });

  it('is played as Black when the learner holds the black pieces', async () => {
    const g = lichessGame({ winner: 'black', status: 'resign', players: { white: { user: { name: 'Opponent_One' }, rating: 1480 }, black: { user: { name: ME }, rating: 1500 } }, pgn: PGN('Opponent_One', ME, '0-1') });
    const { game } = await convertLichessGame(g, ME);
    expect(game).toMatchObject({ color: 'black', result: 'win', termination: 'Fixture_Learner won by resignation', opponent: 'Opponent_One' });
  });

  it('maps the speeds to the classes the app uses', async () => {
    const cls = async (speed: string, extra: Record<string, unknown> = {}) => (await convertLichessGame(lichessGame({ speed, ...extra }), ME)).game!.timeClass;
    expect(await cls('ultraBullet')).toBe('bullet');
    expect(await cls('bullet')).toBe('bullet');
    expect(await cls('rapid')).toBe('rapid');
    expect(await cls('classical')).toBe('rapid');
    // Its rating is Lichess's classical one, which would break the rapid rating line.
    expect((await convertLichessGame(lichessGame({ speed: 'classical' }), ME)).game!.playerRating).toBeNull();
    const daily = await convertLichessGame(lichessGame({ speed: 'correspondence', clock: undefined, daysPerTurn: 3 }), ME);
    expect(daily.game).toMatchObject({ timeClass: 'daily', timeControl: '1/259200' });
  });

  it('says how it ended in the words the endings table reads', () => {
    const at = (status: string, winner?: 'white' | 'black') => terminationText({ status, winner, players: { white: { user: { name: 'A' } }, black: { user: { name: 'B' } } } });
    expect(at('outoftime', 'black')).toBe('B won on time');
    expect(at('timeout', 'white')).toBe('A won by abandonment');
    expect(at('stalemate')).toBe('Game drawn by stalemate');
    expect(at('draw')).toBe('Game drawn');
    const kind = (status: string, winner: 'white' | 'black') => endOf({ termination: at(status, winner) } as GameRecord);
    expect([kind('mate', 'white'), kind('resign', 'white'), kind('outoftime', 'white'), kind('timeout', 'white'), kind('cheat', 'white')]).toEqual(['mate', 'resign', 'time', 'abandon', 'other']);
  });

  it('leaves out games that are not the learner’s own real games', async () => {
    const skip = async (over: Record<string, unknown>) => (await convertLichessGame(lichessGame(over), ME)).skipped;
    expect(await skip({ players: { white: { user: { name: 'Someone' } }, black: { user: { name: 'Else' } } } })).toBe('notPlayer');
    expect(await skip({ variant: 'chess960' })).toBe('variant');
    expect(await skip({ variant: 'fromPosition' })).toBe('variant');
    expect(await skip({ players: { white: { user: { name: ME } }, black: { aiLevel: 3 } } })).toBe('computer');
    expect(await skip({ status: 'aborted' })).toBe('empty');
    expect(await skip({ status: 'noStart' })).toBe('empty');
  });
});

describe('syncing a Lichess account', () => {
  it('keeps the rating after the game, as Chess.com gives it', async () => {
    const g = lichessGame({ players: { white: { user: { name: ME }, rating: 1500, ratingDiff: 7 }, black: { user: { name: 'Opponent_One' }, rating: 1480, ratingDiff: -7 } } });
    expect((await convertLichessGame(g, ME)).game?.playerRating).toBe(1507);
  });

  it('reads the ratings and the last year of games, one request at a time', async () => {
    const db = fresh();
    const now = Date.UTC(2026, 11, 13, 12);
    const { fetcher, calls } = fakeLichess([lichessGame(), lichessGame({ id: 'efgh5678', variant: 'atomic' })]);
    const report = await syncLichess(db, fetcher, ME, now);
    expect(report).toMatchObject({ status: 'ok', added: 1, skipped: { variant: 1 } });
    expect(calls.map((c) => c.accept)).toEqual(['application/json', 'application/x-ndjson']);
    const url = new URL(calls[1]!.url);
    expect(url.pathname).toBe('/api/games/user/Fixture_Learner');
    expect(Number(url.searchParams.get('since'))).toBe(Date.UTC(2026, 0, 1));
    expect(url.searchParams.get('max')).toBe('500');
    expect(url.searchParams.get('pgnInJson')).toBe('true');
    expect(url.searchParams.get('clocks')).toBe('true');
    const ratings = await getMeta<{ site?: string; blitz?: { rating: number }; bullet?: unknown; daily?: { rating: number } }>(db, 'chesscom.ratings');
    expect(ratings).toMatchObject({ site: 'lichess', blitz: { rating: 1512 }, daily: { rating: 1700 } });
    expect(ratings!.bullet).toBeUndefined();
    expect(await db.games.count()).toBe(1);
    expect(await getMeta(db, 'chesscom.gamesOf')).toBe('lichess:fixture_learner');
    expect(await getMeta(db, 'chesscom.lastSync')).toMatchObject({ status: 'ok', added: 1 });
  });

  it('asks next time only for games since the newest one, with a margin, and keeps one row per game', async () => {
    const db = fresh();
    const now = Date.UTC(2026, 11, 13, 12);
    await syncLichess(db, fakeLichess([lichessGame()]).fetcher, ME, now);
    const second = fakeLichess([lichessGame(), lichessGame({ id: 'zzzz9999', createdAt: Date.UTC(2026, 11, 13, 10) })]);
    const report = await syncLichess(db, second.fetcher, ME, now + 1000);
    expect(Number(new URL(second.calls[1]!.url).searchParams.get('since'))).toBe(Date.UTC(2026, 10, 20, 23, 0) + 1 - OVERLAP_MS);
    expect(report.added).toBe(1);
    expect(await db.games.count()).toBe(2);
  });

  it('takes only as many history games as the bound leaves room for', async () => {
    const db = fresh();
    for (let i = 0; i < 480; i++) await db.games.add({ id: `x${i}`, source: 'lichess', url: null, date: '2026-01-01', endDate: '2026-01-01', endTime: null, timeControl: '180+2', timeClass: 'blitz', color: 'white', result: null, termination: null, playerRating: null, opponentRating: null, opponent: '', moves: [], clocks: null, analysis: null, importedAt: 0, updatedAt: 0, analysisKey: null });
    await setMeta(db, 'chesscom.gamesOf', 'lichess:fixture_learner');
    const { fetcher, calls } = fakeLichess([]);
    await syncLichess(db, fetcher, ME, Date.UTC(2026, 11, 13));
    expect(new URL(calls[1]!.url).searchParams.get('max')).toBe('20');
  });

  it('removes another player’s games, Chess.com ones included, when the account changes', async () => {
    const db = fresh();
    await setMeta(db, 'chesscom.gamesOf', 'fixture_learner');
    await db.games.add({ id: 'old', source: 'chess.com', url: null, date: '2026-01-01', endDate: '2026-01-01', endTime: null, timeControl: '600', timeClass: 'rapid', color: 'white', result: null, termination: null, playerRating: null, opponentRating: null, opponent: '', moves: ['e2e4'], clocks: null, analysis: null, importedAt: 0, updatedAt: 0, analysisKey: null });
    await syncLichess(db, fakeLichess([lichessGame()]).fetcher, ME, Date.UTC(2026, 11, 13));
    expect((await db.games.toArray()).map((g) => g.source)).toEqual(['lichess']);
  });

  it('stops quietly when Lichess asks to slow down or does not know the name', async () => {
    const db = fresh();
    const slow = await syncLichess(db, fakeLichess([], { status: 429 }).fetcher, ME, 1000);
    expect(slow.status).toBe('rate-limited');
    expect(await getMeta(db, 'lichess.since')).toBeUndefined();
    const unknown = await syncLichess(db, fakeLichess([], { userStatus: 404 }).fetcher, ME, 2000);
    expect(unknown.status).toBe('not-found');
  });

  it('is what the automatic check runs for a Lichess account, never the Chess.com one', async () => {
    const db = fresh();
    await setMeta(db, 'chesscom.username', storedName('lichess', ME));
    const chesscom: SyncFetch = async () => {
      throw new Error('Chess.com must not be asked');
    };
    const { fetcher, calls } = fakeLichess([lichessGame()]);
    const report = await syncIfDue(db, chesscom, Date.UTC(2026, 11, 13), false, fetcher);
    expect(report?.added).toBe(1);
    expect(calls).toHaveLength(2);
    // Within the next three hours it does not ask again.
    expect(await syncIfDue(db, chesscom, Date.UTC(2026, 11, 13) + 60_000, false, fetcher)).toBeNull();
  });
});
