/**
 * Automatic import of the learner's own games and ratings from Lichess's public API (ADR-103),
 * the same way as from Chess.com: straight from the device, only their own public games, one
 * request at a time (Lichess asks API users never to run requests in parallel, and to wait
 * after a 429).
 *
 * Two requests per pass: the account (its ratings), then the games finished since the last
 * pass, as one stream of JSON lines. The first pass takes the last twelve months and at most
 * HISTORY_GAMES games, the same bound as for Chess.com (ADR-070).
 *
 * Games are stored in the same form as Chess.com's. Lichess's way of telling how a game ended
 * is turned into Chess.com's wording, which the rest of the app reads ("X won on time"), and
 * its speeds into Chess.com's classes: classical counts as rapid, correspondence as daily.
 */
import { parsePgn } from 'chessops/pgn';
import { getMeta, setMeta, type TrainerDB } from '../db/db';
import { finish, gameIdFromUrl, HISTORY_GAMES, HISTORY_MONTHS, localHms, localYmd, type RatingSnapshot, readMainline, type SkipReason, type SyncReport } from './chesscom';
import { storedName } from './site';
import type { GameRecord, PipelineGame, TimeClass } from './types';

export const LICHESS = 'https://lichess.org';

export interface TextResponse {
  status: number;
  text: string;
}
/** (url, accept header) -> the answer's status and body. Throws when the network is unreachable. */
export type TextFetch = (url: string, accept: string) => Promise<TextResponse>;

/** A first pass can stream a few hundred games; Lichess sends about 20 a second to anyone. */
export const LICHESS_TIMEOUT_MS = 90_000;

export const browserTextFetch: TextFetch = async (url, accept) => {
  const res = await fetch(url, { headers: { Accept: accept }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(LICHESS_TIMEOUT_MS) });
  return { status: res.status, text: res.ok ? await res.text() : '' };
};

/** The name as people give it: typed, with an @, or as the address of their Lichess page. */
export function lichessName(typed: string): string {
  const t = typed.trim();
  const fromAddress = /lichess\.org\/@\/([^/?#\s]+)/i.exec(t)?.[1];
  return (fromAddress ?? t).replace(/^@/, '').trim();
}

interface LichessPlayer {
  user?: { name?: string; id?: string };
  /** The rating going into the game; `ratingDiff` is what the game changed it by. */
  rating?: number;
  ratingDiff?: number;
  aiLevel?: number;
}
interface LichessGame {
  id?: string;
  rated?: boolean;
  variant?: string;
  speed?: string;
  createdAt?: number;
  lastMoveAt?: number;
  status?: string;
  winner?: 'white' | 'black';
  players?: { white?: LichessPlayer; black?: LichessPlayer };
  clock?: { initial?: number; increment?: number };
  daysPerTurn?: number;
  pgn?: string;
}

const SPEED: Record<string, TimeClass> = { ultraBullet: 'bullet', bullet: 'bullet', blitz: 'blitz', rapid: 'rapid', classical: 'rapid', correspondence: 'daily' };
/** Statuses of a game that never really happened, or has not ended. */
const NOT_PLAYED = new Set(['aborted', 'noStart', 'created', 'started']);

/** How the game ended, in Chess.com's words, which the endings table reads. */
export function terminationText(g: Pick<LichessGame, 'status' | 'winner' | 'players'>): string | null {
  const nameOf = (c: 'white' | 'black') => g.players?.[c]?.user?.name ?? (c === 'white' ? 'White' : 'Black');
  if (!g.winner) {
    if (g.status === 'stalemate') return 'Game drawn by stalemate';
    if (g.status === 'outoftime') return 'Game drawn by timeout vs insufficient material';
    if (g.status === 'draw') return 'Game drawn';
    return null;
  }
  const by: Record<string, string> = { mate: 'by checkmate', resign: 'by resignation', outoftime: 'on time', timeout: 'by abandonment' };
  return `${nameOf(g.winner)} won ${by[g.status ?? ''] ?? 'by other means'}`;
}

export async function convertLichessGame(raw: unknown, username: string): Promise<{ game?: PipelineGame & { rated?: boolean }; skipped?: SkipReason }> {
  const g = raw as LichessGame;
  const me = username.toLowerCase();
  const white = g.players?.white;
  const black = g.players?.black;
  const color = (white?.user?.name ?? '').toLowerCase() === me ? 'white' : (black?.user?.name ?? '').toLowerCase() === me ? 'black' : null;
  if (!color) return { skipped: 'notPlayer' };
  if (g.variant && g.variant !== 'standard') return { skipped: 'variant' };
  const mine = color === 'white' ? white! : black!;
  const theirs = color === 'white' ? black : white;
  if (theirs?.aiLevel !== undefined || !theirs?.user) return { skipped: 'computer' };
  if (NOT_PLAYED.has(g.status ?? '')) return { skipped: 'empty' };
  const parsed = parsePgn(g.pgn ?? '')[0];
  if (!parsed) return { skipped: 'empty' };
  const h = parsed.headers;
  if (h.get('SetUp') === '1' || (h.get('Variant') && h.get('Variant') !== 'Standard')) return { skipped: 'variant' };
  const line = readMainline(parsed);
  if (!line) return { skipped: 'variant' };
  if (line.moves.length === 0) return { skipped: 'empty' };
  const url = `${LICHESS}/${g.id ?? ''}`;
  const outcome = !g.winner ? (g.status === 'draw' || g.status === 'stalemate' || g.status === 'outoftime' ? 'draw' : null) : g.winner === color ? 'win' : 'loss';
  const started = typeof g.createdAt === 'number' ? new Date(g.createdAt) : null;
  const ended = typeof g.lastMoveAt === 'number' ? new Date(g.lastMoveAt) : started;
  const utcYmd = (d: Date) => d.toISOString().slice(0, 10);
  const timeControl = g.clock ? `${g.clock.initial ?? 0}+${g.clock.increment ?? 0}` : g.daysPerTurn ? `1/${g.daysPerTurn * 86400}` : '-';
  return {
    game: {
      id: await gameIdFromUrl(url),
      source: 'lichess',
      url,
      date: started ? utcYmd(started) : '',
      endDate: ended ? localYmd(ended) : '',
      endTime: ended ? localHms(ended) : null,
      timeControl,
      timeClass: SPEED[g.speed ?? ''] ?? 'unknown',
      color,
      result: outcome,
      termination: terminationText(g),
      // Classical games count with rapid ones, but their rating is a separate one on Lichess: a
      // rapid rating line that mixed the two would jump between them.
      // After the game, as Chess.com gives it: Lichess gives the rating going into the game and the change.
      playerRating: g.speed === 'classical' || mine.rating === undefined ? null : mine.rating + (mine.ratingDiff ?? 0),
      opponentRating: theirs.rating ?? null,
      opponent: theirs.user.name ?? '',
      moves: line.moves,
      clocks: line.clocks.some((c) => c !== null) ? line.clocks : null,
      analysis: null,
      rated: g.rated,
    },
  };
}

/** The learner's current ratings on Lichess, in the same shape as Chess.com's. */
export function lichessRatings(user: unknown, now: number): RatingSnapshot {
  const perfs = ((user as { perfs?: Record<string, { rating?: number; games?: number; prov?: boolean }> })?.perfs ?? {});
  const at = Math.floor(now / 1000);
  const pick = (k: string) => {
    const p = perfs[k];
    return typeof p?.rating === 'number' && (p.games ?? 0) > 0 ? { rating: p.rating, date: at } : undefined;
  };
  return { checkedAt: now, site: 'lichess', rapid: pick('rapid'), blitz: pick('blitz'), daily: pick('correspondence'), bullet: pick('bullet') };
}

/** Longer than any game played with a clock. */
export const OVERLAP_MS = 6 * 60 * 60 * 1000;

const fail = (status: number): SyncReport['status'] | null => (status === 429 ? 'rate-limited' : status === 404 ? 'not-found' : status >= 400 ? 'error' : null);

/**
 * One pass for a Lichess account: ratings, then the games finished since the last complete
 * pass. Games fetched for another account (or from Chess.com) are removed first. Never throws.
 */
export async function syncLichess(db: TrainerDB, fetcher: TextFetch, username: string, now: number = Date.now()): Promise<SyncReport> {
  const report: SyncReport = { status: 'ok', added: 0, skipped: {}, monthsRead: 0, ratings: null, at: now };
  const name = lichessName(username);
  const who = storedName('lichess', name).toLowerCase();
  const owner = await getMeta<string>(db, 'chesscom.gamesOf');
  if (owner !== undefined && owner !== who) {
    await db.games.clear();
    await setMeta(db, 'chesscom.etags', {});
    await setMeta(db, 'chesscom.latestMonth', null);
    await setMeta(db, 'chesscom.ratings', null);
    await setMeta(db, 'lichess.since', null);
  }
  await setMeta(db, 'chesscom.gamesOf', who);
  try {
    const user = await fetcher(`${LICHESS}/api/user/${encodeURIComponent(name)}`, 'application/json');
    const bad = fail(user.status);
    if (bad) return finish(db, { ...report, status: bad, detail: `user: HTTP ${user.status}` });
    report.ratings = lichessRatings(JSON.parse(user.text || '{}'), now);
    await setMeta(db, 'chesscom.ratings', report.ratings);

    const since = (await getMeta<number | null>(db, 'lichess.since')) ?? null;
    const first = since === null;
    const from = since ?? floorMs(now);
    const room = first ? Math.max(0, HISTORY_GAMES - (await db.games.count())) : HISTORY_GAMES;
    const params = new URLSearchParams({
      since: String(from),
      max: String(room),
      perfType: 'ultraBullet,bullet,blitz,rapid,classical,correspondence',
      pgnInJson: 'true',
      clocks: 'true',
      evals: 'false',
      opening: 'false',
    });
    let newest = since ?? 0;
    if (room > 0) {
      const res = await fetcher(`${LICHESS}/api/games/user/${encodeURIComponent(name)}?${params}`, 'application/x-ndjson');
      const badGames = fail(res.status);
      if (badGames) return finish(db, { ...report, status: badGames, detail: `games: HTTP ${res.status}` });
      for (const text of res.text.split('\n')) {
        if (!text.trim()) continue;
        let raw: unknown;
        try {
          raw = JSON.parse(text);
        } catch {
          continue;
        }
        const created = (raw as LichessGame).createdAt;
        if (typeof created === 'number') newest = Math.max(newest, created + 1);
        const { game, skipped } = await convertLichessGame(raw, name);
        if (skipped) {
          report.skipped[skipped] = (report.skipped[skipped] ?? 0) + 1;
          continue;
        }
        if (!game || (await db.games.get(game.id))) continue;
        const row: GameRecord = { ...game, importedAt: now, updatedAt: now, analysisKey: null };
        await db.games.add(row);
        report.added++;
      }
    }
    // Lichess selects games by when they started. The next pass starts a few hours before the
    // newest game seen, so a long game that was still being played then is not missed; the
    // games read twice are recognised by their id.
    await setMeta(db, 'lichess.since', Math.max(from, newest - OVERLAP_MS));
    return finish(db, report);
  } catch (e) {
    const network = e instanceof TypeError || (e as Error)?.name === 'TimeoutError' || (e as Error)?.name === 'AbortError';
    return finish(db, network ? { ...report, status: 'offline' } : { ...report, status: 'error', detail: (e as Error).message });
  }
}

/** The start of the history a first pass takes: the first day of the month twelve months back, as Chess.com's. */
function floorMs(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (HISTORY_MONTHS - 1), 1);
}
