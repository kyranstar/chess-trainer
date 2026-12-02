/**
 * Metrics over the learner's own analysed games. Same discipline as the practice metrics:
 * explicit numerator and denominator, coverage, uncertainty, and the events behind every
 * number. Engine losses are reported as engine losses; no cause is inferred from them.
 */
import { type Confidence, type Interval, PROVISIONAL_N, wilson } from '../metrics/metrics';
import type { GameEvent, GameRecord, TimeClass } from './types';
import { positionFromFen, sameMove } from '../chess/rules';

export interface GameFilter {
  timeClass?: TimeClass;
  /** Inclusive lower bound on the game's end date, YYYY-MM-DD. */
  sinceDate?: string;
}

function select(games: GameRecord[], f: GameFilter = {}): GameRecord[] {
  return games.filter((g) => (!f.timeClass || g.timeClass === f.timeClass) && (!f.sinceDate || g.endDate >= f.sinceDate));
}
const analysed = (games: GameRecord[]) => games.filter((g) => g.analysis);
const byDate = (a: GameRecord, b: GameRecord) => (a.endDate + (a.endTime ?? '') < b.endDate + (b.endTime ?? '') ? -1 : 1);

export interface RatingSeries {
  timeClass: TimeClass;
  n: number;
  points: { date: string; rating: number; gameId: string; result: GameRecord['result'] }[];
  current: { rating: number; date: string } | null;
  /** Rating after the game 20 games before the latest, when there are that many. */
  twentyAgo: number | null;
}

/**
 * Rating after each rated game in one time control, in date order. Never mixed across time
 * controls. An unrated game carries whatever rating the site happened to attach to it (often
 * the rating of another time control), so it is left out.
 */
export function ratingSeries(games: GameRecord[], timeClass: TimeClass): RatingSeries {
  const rows = games.filter((g) => g.timeClass === timeClass && g.playerRating !== null && g.rated !== false).sort(byDate);
  const points = rows.map((g) => ({ date: g.endDate, rating: g.playerRating!, gameId: g.id, result: g.result }));
  const last = points[points.length - 1];
  return { timeClass, n: points.length, points, current: last ? { rating: last.rating, date: last.date } : null, twentyAgo: points.length > 20 ? points[points.length - 21]!.rating : null };
}

export interface Coverage {
  games: number;
  analysedGames: number;
  decisions: number;
  /** Distinct engine settings present; more than one means the analyses are not strictly comparable. */
  analysisKeys: string[];
}

export function gameCoverage(games: GameRecord[], f: GameFilter = {}): Coverage {
  const sel = select(games, f);
  const done = analysed(sel);
  return {
    games: sel.length,
    analysedGames: done.length,
    decisions: done.reduce((t, g) => t + g.analysis!.decisions.length, 0),
    analysisKeys: [...new Set(done.map((g) => g.analysisKey).filter((k): k is string => !!k))].sort(),
  };
}

export interface EventRef {
  game: GameRecord;
  event: GameEvent;
}
const eventsOf = (games: GameRecord[], pred: (e: GameEvent) => boolean): EventRef[] =>
  analysed(games).flatMap((g) => g.analysis!.events.filter(pred).map((event) => ({ game: g, event })));

export interface MajorErrors {
  games: number;
  decisions: number;
  errors: number;
  rate: number | null;
  per100: number | null;
  perGame: number | null;
  interval: Interval | null;
  confidence: Confidence;
  byLabel: Record<'loses-material' | 'allows-mate' | 'misses-material' | 'unclassified', number>;
  events: EventRef[];
}

/**
 * Major-error rate.
 *   numerator   = learner moves that lowered engine expected score by >= the pipeline's threshold
 *   denominator = learner decisions in analysed games (unanalysed games are excluded, not counted as clean)
 * Labels are concrete ("loses material", "allows mate", "misses material") or "unclassified"; none claims a cause.
 */
export function majorErrors(games: GameRecord[], f: GameFilter = {}): MajorErrors {
  const done = analysed(select(games, f));
  const decisions = done.reduce((t, g) => t + g.analysis!.decisions.length, 0);
  const events = eventsOf(done, (e) => e.majorError);
  const byLabel = { 'loses-material': 0, 'allows-mate': 0, 'misses-material': 0, unclassified: 0 };
  for (const { event } of events) byLabel[event.errorLabel ?? 'unclassified']++;
  const rate = decisions ? events.length / decisions : null;
  return {
    games: done.length,
    decisions,
    errors: events.length,
    rate,
    per100: rate === null ? null : rate * 100,
    perGame: done.length ? events.length / done.length : null,
    interval: decisions ? wilson(events.length, decisions) : null,
    confidence: done.length === 0 ? 'none' : done.length < PROVISIONAL_N ? 'provisional' : 'ok',
    byLabel,
    events,
  };
}

/**
 * Whether the move played is the engine's first choice. The two can be spelled differently
 * for castling (king to g1, or king onto the rook), so they are compared as moves.
 */
function tookBest(e: GameEvent): boolean {
  if (e.played === e.best) return true;
  try {
    return sameMove(positionFromFen(e.fen), e.played, e.best);
  } catch {
    return false;
  }
}

export interface Missed {
  available: number;
  missed: number;
  rate: number | null;
  interval: Interval | null;
  confidence: Confidence;
  events: EventRef[];
  /**
   * The same count restricted to positions that were not already won (best expected score
   * under UNDECIDED_BELOW). In a won position a miss cannot cost 10 points, so the overall
   * figure flatters; this one is the meaningful rate.
   */
  undecided: { available: number; missed: number; rate: number | null; interval: Interval | null; events: EventRef[] };
  /**
   * Chances with one clearly best move (it beats the next move by CLEAR_GAP points or is a
   * mate with no equal alternative), each counted once however many moves it stayed on the
   * board; missed when it was never taken. Where several moves win about as much there is
   * nothing to find, and those positions are left out.
   */
  clear: { available: number; missed: number; rate: number | null; interval: Interval | null };
}

export const CLEAR_GAP = 20;

export const UNDECIDED_BELOW = 90;

/**
 * Missed tactical opportunities: positions where the engine's best line mates, or ends at
 * least two points up on the balance before the opponent's last move (so taking back a piece
 * is not a chance), and the move played gave up at least the pipeline's miss threshold.
 * Denominator: all such opportunities among the learner's own decisions.
 */
export function missedOpportunities(games: GameRecord[], f: GameFilter = {}): Missed {
  const done = analysed(select(games, f));
  const available = eventsOf(done, (e) => e.opportunity !== null).length;
  const events = eventsOf(done, (e) => e.missed);
  const open = eventsOf(done, (e) => e.opportunity !== null && e.bestWp < UNDECIDED_BELOW);
  // Not already won: a "miss" here is simply not playing the engine's first choice.
  const openMissed = open.filter((r) => !tookBest(r.event));
  let clearN = 0;
  let clearMissed = 0;
  for (const g of done) {
    for (const c of clearChances(g)) {
      clearN++;
      if (!c.taken) clearMissed++;
    }
  }
  return {
    clear: { available: clearN, missed: clearMissed, rate: clearN ? clearMissed / clearN : null, interval: clearN ? wilson(clearMissed, clearN) : null },
    available,
    missed: events.length,
    rate: available ? events.length / available : null,
    interval: available ? wilson(events.length, available) : null,
    confidence: available === 0 ? 'none' : available < PROVISIONAL_N ? 'provisional' : 'ok',
    events,
    undecided: { available: open.length, missed: openMissed.length, rate: open.length ? openMissed.length / open.length : null, interval: open.length ? wilson(openMissed.length, open.length) : null, events: openMissed },
  };
}

/** One clear chance in one game: where it first stood, where it was last on the board, and whether it was taken. */
export interface ClearChance {
  ply: number;
  lastPly: number;
  taken: boolean;
  /** The decision on which it was taken, or the last on which it stood. */
  event: GameEvent;
}

/**
 * Clear chances in one analysed game: one move beats every other by CLEAR_GAP points or more.
 * Consecutive moves of the learner on which the same chance stayed available are one chance,
 * missed only if it was never taken.
 */
export function clearChances(g: GameRecord): ClearChance[] {
  if (!g.analysis) return [];
  const evs = g.analysis.events.filter((e) => e.opportunity !== null && e.secondWp !== null && e.bestWp - e.secondWp >= CLEAR_GAP).sort((a, b) => a.ply - b.ply);
  const out: ClearChance[] = [];
  let i = 0;
  while (i < evs.length) {
    let j = i;
    while (j + 1 < evs.length && evs[j + 1]!.ply === evs[j]!.ply + 2 && !tookBest(evs[j]!)) j++;
    out.push({ ply: evs[i]!.ply, lastPly: evs[j]!.ply, taken: tookBest(evs[j]!), event: evs[j]! });
    i = j + 1;
  }
  return out;
}

export const LOW_CLOCK_FRACTION = 0.1;
export const CLOCK_MIN_DECISIONS = 30;

export interface ClockPressure {
  low: { decisions: number; errors: number };
  normal: { decisions: number; errors: number };
  /** Games without clock data (for example daily games), excluded from both groups. */
  noClock: number;
  /** Games not yet measured on this device: without the position's standing they cannot be compared. */
  unmeasured: number;
  /** Both groups have at least CLOCK_MIN_DECISIONS decisions. */
  enough: boolean;
}

/**
 * Major errors on moves begun with under 10% of the starting time left, against all other
 * clocked decisions, in positions that were still undecided (expected score 10 to 90).
 * Most moves made with little time are made in games already won or lost, where a major
 * error is impossible by definition; counting them made time trouble look harmless.
 */
export function clockPressure(games: GameRecord[], f: GameFilter = {}): ClockPressure {
  const out: ClockPressure = { low: { decisions: 0, errors: 0 }, normal: { decisions: 0, errors: 0 }, noClock: 0, unmeasured: 0, enough: false };
  for (const g of select(games, f)) {
    const base = Number(g.timeControl.split('+')[0]);
    if (!g.clocks || !Number.isFinite(base) || base <= 0 || g.timeClass === 'daily') {
      out.noClock++;
      continue;
    }
    const facts = g.measure?.facts;
    if (!g.measure || !facts) {
      out.unmeasured++;
      continue;
    }
    const wpAt = new Map(facts.map((x) => [x.ply, x.wp]));
    // The recorded clock is the time left AFTER a move. What matters is the time available
    // when the move was chosen: the clock after the learner's previous move (the starting time
    // for their first), so a long think is not mistaken for a move made in time trouble.
    let before: number | null = base;
    for (const [ply, loss, clock] of g.measure.decisions) {
      const wp = wpAt.get(ply);
      if (before !== null && wp !== undefined && wp >= 10 && wp <= 90) {
        const bucket = before < base * LOW_CLOCK_FRACTION ? out.low : out.normal;
        bucket.decisions++;
        if (loss >= 20) bucket.errors++;
      }
      before = clock;
    }
  }
  out.enough = out.low.decisions >= CLOCK_MIN_DECISIONS && out.normal.decisions >= CLOCK_MIN_DECISIONS;
  return out;
}

export interface DrillPosition extends EventRef {
  /** Review-queue id. */
  id: string;
}

/** Positions from the learner's games where they missed a move that the engine found clearly best. */
export function drillPositions(games: GameRecord[]): DrillPosition[] {
  return eventsOf(games, (e) => e.drill)
    .map((r) => ({ ...r, id: `game:${r.game.id}:${r.event.ply}` }))
    .sort((a, b) => (a.game.endDate > b.game.endDate ? -1 : a.game.endDate < b.game.endDate ? 1 : a.event.ply - b.event.ply));
}

export interface EarlyBlunders {
  /** Rated games of the time control that have a measurement record. */
  games: number;
  withBlunder: number;
  rate: number | null;
  interval: Interval | null;
  confidence: Confidence;
  /** The first such move in each affected game. */
  events: EventRef[];
  /**
   * The latest `window` eligible games and the `window` before them, by date. A group is given
   * only when every game in both groups is measured: an unmeasured game is never replaced by
   * an older one, which would change what "the latest" means.
   */
  recent: { games: number; withBlunder: number } | null;
  previous: { games: number; withBlunder: number } | null;
  /** Games inside those two groups that are not measured yet. */
  windowPending: number;
  /**
   * Measured games that ended before the day training began, and from that day on. "Last 20
   * against the 20 before" can be two groups from the same side of that day; this cannot.
   */
  beforeTraining: { games: number; withBlunder: number } | null;
  sinceTraining: { games: number; withBlunder: number } | null;
  /** Eligible games still waiting for their measurement record; they are in neither count. */
  pending: number;
  /** Secondary: every such move (not only the first per game) per decision in the same move range. */
  moves: { events: number; decisions: number };
  /** The one engine setting all counted games were measured with, or null when none are. */
  protocol: string | null;
  /**
   * Every eligible game in date order, measured or not, with its first early blunder when it
   * has one: the games behind the strip on Progress. An unmeasured game is in neither count.
   */
  strip: { game: GameRecord; measured: boolean; event: GameEvent | null }[];
}

export const EARLY_MOVES = 20;
export const COMPARE_WINDOW = 20;

/**
 * The headline transfer measure, fixed in advance (ADR-027):
 *   games in which the learner made, within their first `maxMove` moves, a move that the engine
 *   shows losing material or allowing mate in a short line  /  analysed rated games of one time control.
 * The game is the unit, so the Wilson interval is on games, not on moves. `recent` and
 * `previous` are the latest `window` games and the `window` before them, for a like-for-like look.
 */
export function earlyBlunderGames(games: GameRecord[], opts: { timeClass: TimeClass; maxMove?: number; window?: number; sinceDate?: string; trainingStart?: string }): EarlyBlunders {
  const maxPly = (opts.maxMove ?? EARLY_MOVES) * 2;
  const window = opts.window ?? COMPARE_WINDOW;
  const eligible = select(games, { timeClass: opts.timeClass, sinceDate: opts.sinceDate }).filter((g) => g.rated !== false && g.moves.length > 0);
  // One protocol only: the measurement record of the setting most games have. Anything else waits.
  const count = new Map<string, number>();
  for (const g of eligible) if (g.measure && g.measureKey) count.set(g.measureKey, (count.get(g.measureKey) ?? 0) + 1);
  const protocol = [...count].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? 1 : -1))[0]?.[0] ?? null;
  const isMeasured = (g: GameRecord) => !!g.measure && g.measureKey === protocol;
  const pool = eligible.filter(isMeasured).sort(byDate);
  const targets = (g: GameRecord) => g.measure!.events.filter((e) => !!e.target && e.ply < maxPly);
  const flag = (g: GameRecord) => ({ game: g, event: targets(g)[0] });
  const flagged = pool.map(flag);
  // The comparison groups are fixed by date first, among all eligible games, measured or not.
  const inWindows = eligible.slice().sort(byDate).slice(-2 * window);
  const complete = inWindows.length === 2 * window && inWindows.every(isMeasured);
  const hits = flagged.filter((x): x is { game: GameRecord; event: GameEvent } => !!x.event);
  const slice = (xs: typeof flagged) => ({ games: xs.length, withBlunder: xs.filter((x) => x.event).length });
  const n = pool.length;
  return {
    games: n,
    withBlunder: hits.length,
    rate: n ? hits.length / n : null,
    interval: n ? wilson(hits.length, n) : null,
    confidence: n === 0 ? 'none' : n < PROVISIONAL_N ? 'provisional' : 'ok',
    events: hits,
    recent: complete ? slice(inWindows.slice(window).map(flag)) : null,
    previous: complete ? slice(inWindows.slice(0, window).map(flag)) : null,
    windowPending: inWindows.filter((g) => !isMeasured(g)).length,
    beforeTraining: opts.trainingStart ? slice(flagged.filter((x) => x.game.endDate < opts.trainingStart!)) : null,
    sinceTraining: opts.trainingStart ? slice(flagged.filter((x) => x.game.endDate >= opts.trainingStart!)) : null,
    pending: eligible.length - n,
    moves: {
      events: pool.reduce((t, g) => t + targets(g).length, 0),
      decisions: pool.reduce((t, g) => t + g.measure!.decisions.filter((d) => d[0] < maxPly).length, 0),
    },
    protocol,
    strip: eligible.slice().sort(byDate).map((g) => (isMeasured(g) ? { game: g, measured: true, event: targets(g)[0] ?? null } : { game: g, measured: false, event: null })),
  };
}

export interface TimeUse {
  /** Games of the time control with clock data and a measurement record. */
  games: number;
  losses: number;
  /** Losses in which the learner's time ran out: a fallen flag, a different observation from a clock reading. */
  lossesOnTime: number;
  /**
   * Of the losses that were not on time: the median share of the starting time on the clock
   * after the learner's last completed move. The PGN records the clock after each move, not
   * at the end of the game, so time spent on a final move that was never made is not in it.
   */
  medianEndShareLosses: number | null;
  /** Of the losses that were not on time: how many had over half the starting time left after the last completed move. */
  lossesOverHalfUnused: number;
  /** Decisions begun with over half the starting time left, and how many were major errors (20+ points). */
  overHalf: { decisions: number; errors: number };
  /** The same for decisions begun with half the starting time or less. */
  halfOrLess: { decisions: number; errors: number };
  /** Decisions left out because the clock before them is not recorded. */
  clockUnknown: number;
}

export interface ClockLeft {
  /** The starting time of the games counted, in seconds: that of the newest game with a clock. */
  base: number;
  /** How many games are counted (the newest ones of that starting time). */
  games: number;
  /** Median seconds on the learner's clock after their last completed move. */
  left: number;
  /** Median seconds spent on a move (never less than none: an increment can put time back). */
  perMove: number;
  /** The same median of time left over the games before these, when there are as many of them. */
  before: { games: number; left: number } | null;
  /** Major errors (20+ points) in these games, and how many of them were begun with over half the starting time left. */
  errors: { all: number; overHalf: number };
}

/** Too few games say nothing about a habit. */
export const CLOCK_LEFT_MIN = 5;

/**
 * How much of the clock is left unused (ADR-072). The owner's ten-minute games ended with a
 * median of 4:43 on his clock and most of his big mistakes came with over five minutes
 * left: the time he does not use is where a way to think has room. Facts only, of one time
 * control (a count over mixed time controls would mean nothing), newest `window` games.
 * The clock is read after the learner's last completed move, as in `timeUse`.
 */
export function clockLeft(games: GameRecord[], timeClass: TimeClass, window = 20): ClockLeft | null {
  const median = (xs: number[]) => {
    const v = xs.slice().sort((a, b) => a - b);
    return v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2;
  };
  const baseOf = (g: GameRecord) => Number(g.timeControl.split('+')[0]);
  const usable = select(games, { timeClass }).filter((g) => g.clocks && g.measure?.decisions?.some((d) => d[2] !== null) && Number.isFinite(baseOf(g)) && baseOf(g) > 0).sort(byDate);
  const newest = usable[usable.length - 1];
  if (!newest) return null;
  const base = baseOf(newest);
  const same = usable.filter((g) => baseOf(g) === base);
  const now = same.slice(-window);
  if (now.length < Math.min(CLOCK_LEFT_MIN, window)) return null;
  const lastClock = (g: GameRecord) => g.measure!.decisions.reduce<number>((last, d) => (d[2] !== null ? d[2] : last), base);
  const spent: number[] = [];
  const errors = { all: 0, overHalf: 0 };
  for (const g of now) {
    let before: number | null = base;
    for (const [, loss, clock] of g.measure!.decisions) {
      if (before !== null && clock !== null) spent.push(Math.max(0, before - clock));
      if (loss >= 20 && before !== null) {
        errors.all++;
        if (before > base / 2) errors.overHalf++;
      }
      before = clock;
    }
  }
  const earlier = same.slice(0, -window).slice(-window);
  return {
    base, games: now.length, left: median(now.map(lastClock)), perMove: spent.length ? median(spent) : 0,
    before: earlier.length >= window ? { games: earlier.length, left: median(earlier.map(lastClock)) } : null,
    errors,
  };
}

/** Chess.com words a loss on time as "<winner> won on time". */
function lostOnTime(g: GameRecord): boolean {
  return g.result === 'loss' && /\bon time\b/i.test(g.termination ?? '');
}

/**
 * How the clock was used in real games. Facts only: whether time was actually short when
 * games were lost and when errors were made. The clock before a move is the clock after the
 * learner's previous move (the starting time for his first).
 */
export function timeUse(games: GameRecord[], timeClass: TimeClass, f: { sinceDate?: string } = {}): TimeUse {
  const out: TimeUse = { games: 0, losses: 0, lossesOnTime: 0, medianEndShareLosses: null, lossesOverHalfUnused: 0, overHalf: { decisions: 0, errors: 0 }, halfOrLess: { decisions: 0, errors: 0 }, clockUnknown: 0 };
  const ends: number[] = [];
  for (const g of select(games, { timeClass, sinceDate: f.sinceDate })) {
    const base = Number(g.timeControl.split('+')[0]);
    const decisions = g.measure?.decisions;
    if (!g.clocks || !decisions || !Number.isFinite(base) || base <= 0) continue;
    out.games++;
    let before: number | null = base;
    let last: number | null = null;
    for (const [, loss, clock] of decisions) {
      if (before === null) out.clockUnknown++;
      else {
        const bucket = before > base / 2 ? out.overHalf : out.halfOrLess;
        bucket.decisions++;
        if (loss >= 20) bucket.errors++;
      }
      before = clock;
      if (clock !== null) last = clock;
    }
    if (g.result !== 'loss') continue;
    if (lostOnTime(g)) {
      out.losses++;
      out.lossesOnTime++;
      continue;
    }
    if (last === null) continue;
    out.losses++;
    ends.push(last / base);
    if (last > base / 2) out.lossesOverHalfUnused++;
  }
  if (ends.length) {
    ends.sort((a, b) => a - b);
    const mid = Math.floor(ends.length / 2);
    out.medianEndShareLosses = ends.length % 2 ? ends[mid]! : (ends[mid - 1]! + ends[mid]!) / 2;
  }
  return out;
}

