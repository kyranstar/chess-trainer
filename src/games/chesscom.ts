/**
 * Automatic import of the owner's own games and ratings from Chess.com's Published-Data API,
 * straight from the device (the API answers cross-origin requests).
 *
 * Only when the owner has entered their username. Only their own public games and ratings.
 * Strictly serial, one pass per sync: stats, the archive list, then months that were never
 * read plus the current month. Past months never change, so they are read once. A 429 or a
 * network failure ends the pass quietly; everything already stored stays.
 *
 * Game ids are the same hash of the game link that the Mac pipeline uses, so a game that
 * arrives by both routes is one row, and a stored analysis is never overwritten from here.
 */
import { type Game as PgnGame, parsePgn, type PgnNodeData, startingPosition } from 'chessops/pgn';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { getMeta, setMeta, type TrainerDB } from '../db/db';
import type { GameRecord, PipelineGame, TimeClass } from './types';

export const CHESSCOM_API = 'https://api.chess.com/pub/player';

export interface SyncResponse {
  status: number;
  json: unknown;
  etag: string | null;
}
/** (url, etag we already hold or null) -> response. Throws when the network is unreachable. */
export type SyncFetch = (url: string, etag: string | null) => Promise<SyncResponse>;

/** Browser transport. `no-cache` makes the browser revalidate with its own stored ETag. */
/** A request that has not answered after this long is given up (a train going into a tunnel). */
export const FETCH_TIMEOUT_MS = 20_000;

export const browserFetch: SyncFetch = async (url) => {
  const res = await fetch(url, { cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  return { status: res.status, json: res.ok ? await res.json() : null, etag: res.headers.get('ETag') };
};

export async function gameIdFromUrl(url: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

interface ApiGame {
  url?: string;
  pgn?: string;
  time_control?: string;
  time_class?: string;
  rated?: boolean;
  end_time?: number;
  rules?: string;
  white?: { username?: string; rating?: number };
  black?: { username?: string; rating?: number };
}

export type SkipReason = 'notPlayer' | 'variant' | 'computer' | 'empty';
const CLK = /\[%clk (\d+):(\d\d):(\d\d(?:\.\d+)?)\]/;
const CLASSES: TimeClass[] = ['rapid', 'blitz', 'bullet', 'daily'];

/** Chess.com's boundaries: estimated duration = base + 40 x increment; under 3 min bullet, under 10 blitz. */
export function timeClassOf(tc: string): TimeClass {
  if (!tc || tc === '-') return 'unknown';
  if (tc.includes('/')) return 'daily';
  const [base, inc] = tc.split('+');
  const est = Number(base) + 40 * Number(inc ?? 0);
  if (!Number.isFinite(est)) return 'unknown';
  return est < 180 ? 'bullet' : est < 600 ? 'blitz' : 'rapid';
}

/** The moves (UCI) and the clock after each, from a parsed PGN game; null when its start position cannot be set up. */
export function readMainline(parsed: PgnGame<PgnNodeData>): { moves: string[]; clocks: (number | null)[] } | null {
  const start = startingPosition(parsed.headers);
  if (start.isErr) return null;
  const pos = start.value;
  const moves: string[] = [];
  const clocks: (number | null)[] = [];
  for (const node of parsed.moves.mainline()) {
    const move = parseSan(pos, node.san);
    if (!move) break;
    moves.push(makeUci(move));
    pos.play(move);
    const m = (node.comments ?? []).join(' ').match(CLK);
    clocks.push(m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null);
  }
  return { moves, clocks };
}

export async function convertChessComGame(raw: unknown, username: string): Promise<{ game?: PipelineGame & { rated?: boolean }; skipped?: SkipReason }> {
  const g = raw as ApiGame;
  const me = username.toLowerCase();
  const white = g.white?.username ?? '';
  const black = g.black?.username ?? '';
  if (white.toLowerCase() !== me && black.toLowerCase() !== me) return { skipped: 'notPlayer' };
  if (g.rules && g.rules !== 'chess') return { skipped: 'variant' };
  const parsed = parsePgn(g.pgn ?? '')[0];
  if (!parsed) return { skipped: 'empty' };
  const h = parsed.headers;
  if ((h.get('Event') ?? '').startsWith('Play vs') || (g.url ?? '').includes('/game/computer/')) return { skipped: 'computer' };
  if (h.get('SetUp') === '1' || (h.get('Variant') && h.get('Variant') !== 'Standard')) return { skipped: 'variant' };
  const line = readMainline(parsed);
  if (!line) return { skipped: 'variant' };
  const { moves, clocks } = line;
  if (moves.length === 0) return { skipped: 'empty' };
  const color = white.toLowerCase() === me ? 'white' : 'black';
  const result = h.get('Result');
  const outcome = result === '1/2-1/2' ? 'draw' : result === '1-0' ? (color === 'white' ? 'win' : 'loss') : result === '0-1' ? (color === 'black' ? 'win' : 'loss') : null;
  const tc = g.time_control ?? h.get('TimeControl') ?? '';
  const dash = (s: string | undefined) => (s ?? '').replace(/\./g, '-');
  const ended = typeof g.end_time === 'number' && g.end_time > 0 ? new Date(g.end_time * 1000) : null;
  const url = g.url ?? h.get('Link') ?? '';
  const timeClass = CLASSES.includes(g.time_class as TimeClass) ? (g.time_class as TimeClass) : timeClassOf(tc);
  return {
    game: {
      id: await gameIdFromUrl(url),
      source: 'chess.com',
      url: url || null,
      date: dash(h.get('UTCDate') ?? h.get('Date')),
      // The day the game ended on the learner's own calendar. The PGN tags are in UTC: an
      // evening game west of Greenwich would be dated tomorrow, and "you played yesterday"
      // would be wrong the next morning.
      endDate: ended ? localYmd(ended) : dash(h.get('EndDate') ?? h.get('UTCDate') ?? h.get('Date')),
      endTime: ended ? localHms(ended) : (h.get('EndTime') ?? h.get('UTCTime') ?? null),
      timeControl: tc,
      timeClass,
      color,
      result: outcome,
      termination: h.get('Termination') ?? null,
      playerRating: (color === 'white' ? g.white?.rating : g.black?.rating) ?? null,
      opponentRating: (color === 'white' ? g.black?.rating : g.white?.rating) ?? null,
      opponent: color === 'white' ? black : white,
      moves,
      clocks: clocks.some((c) => c !== null) ? clocks : null,
      analysis: null,
      rated: g.rated,
    },
  };
}

export interface RatingSnapshot {
  checkedAt: number;
  /** Where the ratings are from; absent means Chess.com (ADR-103). */
  site?: 'chess.com' | 'lichess';
  rapid?: { rating: number; date: number };
  blitz?: { rating: number; date: number };
  daily?: { rating: number; date: number };
  bullet?: { rating: number; date: number };
}

export interface SyncReport {
  status: 'ok' | 'offline' | 'rate-limited' | 'not-found' | 'error';
  added: number;
  skipped: Partial<Record<SkipReason, number>>;
  monthsRead: number;
  ratings: RatingSnapshot | null;
  at: number;
  detail?: string;
}

const two = (n: number) => String(n).padStart(2, '0');
export const localYmd = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const localHms = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;

function ratingsFrom(stats: unknown, now: number): RatingSnapshot {
  const s = stats as Record<string, { last?: { rating?: number; date?: number } } | undefined>;
  const pick = (k: string) => (typeof s[k]?.last?.rating === 'number' ? { rating: s[k]!.last!.rating!, date: s[k]!.last!.date ?? 0 } : undefined);
  return { checkedAt: now, rapid: pick('chess_rapid'), blitz: pick('chess_blitz'), daily: pick('chess_daily'), bullet: pick('chess_bullet') };
}

/**
 * One pass: ratings, then every month never read, plus every month from the one that was the
 * newest at the last complete pass onward. That month was still running when it was read, so
 * games finished in it afterwards would otherwise be lost for good once a newer month exists.
 * Games fetched for a different username are removed first. Never throws.
 */
/**
 * How much history a first read takes (ADR-070): the last twelve months, and no month never
 * read before once the device holds this many games. Everything is analysed on the device and
 * kept in the copy saved to an account; someone with several thousand games had days of
 * analysis and a copy too large to save. Months read before the rule existed stay as they are.
 */
export const HISTORY_MONTHS = 12;
export const HISTORY_GAMES = 500;
/** "…/games/2026/03" for the month twelve months before `now`, as the archive addresses end. */
export function historyFloor(now: number): string {
  const d = new Date(now);
  const f = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (HISTORY_MONTHS - 1), 1));
  return `${f.getUTCFullYear()}/${String(f.getUTCMonth() + 1).padStart(2, '0')}`;
}

export async function syncChessCom(db: TrainerDB, fetcher: SyncFetch, username: string, now: number = Date.now()): Promise<SyncReport> {
  const report: SyncReport = { status: 'ok', added: 0, skipped: {}, monthsRead: 0, ratings: null, at: now };
  const base = `${CHESSCOM_API}/${encodeURIComponent(username.trim().toLowerCase())}`;
  const who = username.trim().toLowerCase();
  const owner = await getMeta<string>(db, 'chesscom.gamesOf');
  if (owner !== undefined && owner !== who) {
    // The handle was changed: the stored games are another player's and must not stay in any number.
    await db.games.clear();
    await setMeta(db, 'chesscom.etags', {});
    await setMeta(db, 'chesscom.latestMonth', null);
    await setMeta(db, 'chesscom.ratings', null);
  }
  await setMeta(db, 'chesscom.gamesOf', who);
  const etags = (await getMeta<Record<string, string>>(db, 'chesscom.etags')) ?? {};
  const months0 = Object.keys(etags).sort();
  // Before this rule existed the newest month was not recorded: fall back to the newest month read so far.
  const previousLatest = (await getMeta<string | null>(db, 'chesscom.latestMonth')) ?? months0[months0.length - 1] ?? null;
  const fail = (status: number): SyncReport['status'] | null => (status === 429 ? 'rate-limited' : status === 404 ? 'not-found' : status >= 400 ? 'error' : null);
  try {
    const stats = await fetcher(`${base}/stats`, null);
    const bad = fail(stats.status);
    if (bad) return finish(db, { ...report, status: bad, detail: `stats: HTTP ${stats.status}` });
    report.ratings = ratingsFrom(stats.json, now);
    await setMeta(db, 'chesscom.ratings', report.ratings);

    const list = await fetcher(`${base}/games/archives`, null);
    const badList = fail(list.status);
    if (badList) return finish(db, { ...report, status: badList, detail: `archives: HTTP ${list.status}` });
    const every = [...((list.json as { archives?: string[] })?.archives ?? [])].sort();
    const latest = every[every.length - 1];
    // A month never read is taken only if it is within the last twelve; newest first, so that
    // the bound on games keeps the most recent ones.
    const floor = historyFloor(now);
    const newestRead = months0[months0.length - 1];
    const months = every.filter((url) => etags[url] || url.slice(-7) >= floor).reverse();
    let failed: { status: SyncReport['status']; detail: string } | null = null;
    for (const url of months) {
      // The bound on games is for history only: a month newer than any read before holds new
      // games and is always read.
      const history = !etags[url] && (newestRead === undefined || url < newestRead);
      if (history && (await db.games.count()) >= HISTORY_GAMES) continue;
      // A month already read is final only if it had ended by the time of the last complete
      // pass, and it is not one of the two newest: Chess.com's answer for the month just ended
      // can lag behind, so that month is read again as long as it is the previous one.
      const newestTwo = url === latest || url === every[every.length - 2];
      if (etags[url] && !newestTwo && !(previousLatest !== null && url >= previousLatest)) continue;
      const res = await fetcher(url, etags[url] ?? null);
      if (res.status === 304) continue;
      const badMonth = fail(res.status);
      if (badMonth === 'rate-limited') return finish(db, { ...report, status: badMonth, detail: `${url.slice(-7)}: HTTP ${res.status}` });
      if (badMonth) {
        // One month that cannot be read does not stop the others; it is tried again next time.
        failed ??= { status: badMonth, detail: `${url.slice(-7)}: HTTP ${res.status}` };
        continue;
      }
      report.monthsRead++;
      for (const raw of (res.json as { games?: unknown[] })?.games ?? []) {
        const { game, skipped } = await convertChessComGame(raw, username);
        if (skipped) {
          report.skipped[skipped] = (report.skipped[skipped] ?? 0) + 1;
          continue;
        }
        if (!game) continue;
        const have = await db.games.get(game.id);
        if (have) {
          // A game that arrived as a PGN file does not say whether it was rated; the API does.
          if (have.rated === undefined && game.rated !== undefined) await db.games.put({ ...have, rated: game.rated, updatedAt: now });
          continue;
        }
        const row: GameRecord = { ...game, importedAt: now, updatedAt: now, analysisKey: null };
        await db.games.add(row);
        report.added++;
      }
      etags[url] = res.etag ?? 'read';
      await setMeta(db, 'chesscom.etags', etags);
    }
    if (failed) return finish(db, { ...report, ...failed });
    await setMeta(db, 'chesscom.latestMonth', latest ?? null);
    return finish(db, report);
  } catch (e) {
    // A failed network request is a TypeError; anything else is a fault of ours and is said so.
    const network = e instanceof TypeError || (e as Error)?.name === 'TimeoutError' || (e as Error)?.name === 'AbortError';
    return finish(db, network ? { ...report, status: 'offline' } : { ...report, status: 'error', detail: (e as Error).message });
  }
}

export async function finish(db: TrainerDB, report: SyncReport): Promise<SyncReport> {
  await setMeta(db, 'chesscom.lastSync', { at: report.at, status: report.status, added: report.added, detail: report.detail ?? null });
  return report;
}
