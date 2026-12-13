import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { href, type Route } from '../app/router';
import { type Learner, useDb, useDueReviews, useFocusMode, useNow } from '../app/store';
import { STARTING_PROFILE } from '../app/profile';
import { isAdminLike } from '../account/role';
import { applyUci, fenAfter, fenOf, positionFromFen, sameMove, sanOf } from '../chess/rules';
import { getMeta, recordAttempt, setMeta } from '../db/db';
import type { Attempt, AttemptContext } from '../db/types';
import { runSyncRound, useSyncState } from '../app/useAutoSync';
import type { RatingSnapshot } from '../games/chesscom';
import { type GamesSite, linkedAccount, SITE_LABEL, storedName } from '../games/site';
import { clockPressure, CLOCK_MIN_DECISIONS, type DrillPosition, drillPositions, earlyBlunderGames, type EventRef, gameCoverage, majorErrors, missedOpportunities, ratingSeries, UNDECIDED_BELOW } from '../games/metrics';
import type { GameRecord, TimeClass } from '../games/types';
import { formatPct, PROVISIONAL_N } from '../metrics/metrics';
import { Board } from './Board';
import { useArmed, useScreenChange } from '../app/tapGuard';
import { bestLineFor } from '../engine/interactive';
import { type Candidate, mergeLines, ucisOfSanLine } from '../chess/line';
import { useOtherMovesAhead, useResultLines } from './Lines';
import { Ask, gameRef, KeepLast, ResultTitle, RunFrame, useFlaggable, useItem, useRunNote } from './Stage';
import { shortDate } from './charts';
import { reviewKey } from '../schedule/position';
import { byPhase, byType, chanceList, rapidRows } from '../progress/series';
import { cohortGames, DEEP_AREAS } from '../progress/deep';
import { type Motif, MOTIF_NAME, motifEvents } from '../games/motifs';

export function useGames(): GameRecord[] | undefined {
  const db = useDb();
  return useLiveQuery(() => db.games.orderBy('endDate').toArray(), [db]);
}

const CLASSES: { key: TimeClass; label: string }[] = [
  { key: 'rapid', label: 'Rapid' },
  { key: 'blitz', label: 'Blitz' },
  { key: 'daily', label: 'Daily' },
  { key: 'bullet', label: 'Bullet' },
];
const LABEL_TEXT = {
  'loses-material': 'loses material in a short line',
  'allows-mate': 'allows a short mate',
  'misses-material': 'passes up material that could be won',
  unclassified: 'no concrete short line found',
} as const;

/** Rating after each game as a small line, one time control at a time. */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = Math.max(1, hi - lo);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(26 - ((v - lo) / span) * 24).toFixed(1)}`).join(' ');
  return (
    <svg className="spark" viewBox="0 0 100 28" preserveAspectRatio="none" role="img" aria-label={`Rating from ${values[0]} to ${values[values.length - 1]}, low ${lo}, high ${hi}`}>
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function GameCards({ sinceDate, periodLabel, period }: { sinceDate: string | undefined; periodLabel: string; period: string }) {
  const games = useGames();
  const live = useLiveRatings();
  if (!games) return null;
  if (games.length === 0 && !isAdminLike()) {
    return (
      <section className="card" data-testid="card-ratings">
        <h2>Game ratings</h2>
        <p className="definition-small">No games yet. Link Chess.com or Lichess on the Account page.</p>
      </section>
    );
  }
  if (games.length === 0) {
    return (
      <section className="card" data-testid="card-ratings">
        <h2>Game ratings</h2>
        <ul className="rating-list">
          {STARTING_PROFILE.ratings.map((r) => (<li key={r.label}><span>{r.label}</span><strong>{r.value}</strong></li>))}
        </ul>
        <p className="definition-small">{STARTING_PROFILE.source}, {STARTING_PROFILE.enteredOn}.</p>
      </section>
    );
  }
  const f = { sinceDate };
  const cov = gameCoverage(games, f);
  const errs = majorErrors(games, f);
  const missed = missedOpportunities(games, f);
  const clock = clockPressure(games, f);
  return (
    <>
      <section className="card" data-testid="card-ratings">
        <h2>Rating by time control</h2>
        <table className="concept-table">
          <thead><tr><th scope="col">Time control</th><th scope="col">Now</th><th scope="col">Games</th><th scope="col">Trend</th></tr></thead>
          <tbody>
            {CLASSES.map(({ key, label }) => {
              const s = ratingSeries(games, key);
              if (s.n === 0) return null;
              return (
                <tr key={key} data-testid={`rating-${key}`} data-current={s.current!.rating}>
                  <th scope="row">{label}<span className="row-stage">after the game on {s.current!.date}</span></th>
                  <td><strong>{s.current!.rating}</strong>{s.twentyAgo !== null && <span className="row-stage">{s.current!.rating - s.twentyAgo >= 0 ? '+' : ''}{s.current!.rating - s.twentyAgo} over 20 games</span>}</td>
                  <td>{s.n}</td>
                  <td><Sparkline values={s.points.map((p) => p.rating)} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {live && (
          <p data-testid="live-ratings">
            {siteOf(live)} now: {([['rapid', 'Rapid'], ['blitz', 'Blitz'], ['daily', 'Daily'], ['bullet', 'Bullet']] as const).filter(([k]) => live[k]).map(([k, label]) => `${label} ${live[k]!.rating}`).join(', ')} (checked {new Date(live.checkedAt).toLocaleString()}).
          </p>
        )}
        <p className="definition-small">Your rating after each game, by time control.</p>
      </section>

      <section className="card" data-testid="card-errors">
        <h2>Major errors in your games</h2>
        {errs.decisions === 0 ? (
          <p className="metric-empty" data-testid="insufficient">Insufficient data: no analysed games in this period.</p>
        ) : (
          <>
            <p className="metric-line">
              <span className="metric-value">{errs.per100!.toFixed(1)}</span>
              <span className="metric-pct">per 100 decisions</span>
              <span className="metric-range">{errs.errors} in {errs.decisions} decisions, plausible range {(errs.interval!.lo * 100).toFixed(1)}–{(errs.interval!.hi * 100).toFixed(1)}</span>
              {errs.confidence === 'provisional' && <span className="badge">provisional, fewer than {PROVISIONAL_N} games</span>}
            </p>
            <p>{errs.perGame!.toFixed(1)} per game over {errs.games} analysed game{errs.games === 1 ? '' : 's'}. {errs.byLabel['loses-material']} lose material in a short line, {errs.byLabel['allows-mate']} allow a short mate, {errs.byLabel['misses-material']} pass up material that could be won, {errs.byLabel.unclassified} have no concrete short line.</p>
            <table className="concept-table">
              <thead><tr><th scope="col">Time control</th><th scope="col">Errors / decisions</th><th scope="col">Per 100</th></tr></thead>
              <tbody>
                {CLASSES.map(({ key, label }) => {
                  const m = majorErrors(games, { ...f, timeClass: key });
                  return m.decisions === 0 ? null : (
                    <tr key={key} data-testid={`errors-${key}`}><th scope="row">{label}</th><td>{m.errors}/{m.decisions}</td><td>{m.per100!.toFixed(1)}</td></tr>
                  );
                })}
              </tbody>
            </table>
            <a href={href('progress/game-events', { kind: 'errors', period })} data-testid="view-errors">View the {errs.errors} positions</a>
          </>
        )}
        <p className="definition-small">
          A major error is one of your moves that lowered the engine’s expected score by 20 points or more; the rate is per decision you made in analysed games; {periodLabel}. Coverage: {cov.analysedGames} of {cov.games} imported games analysed ({cov.decisions} decisions){cov.analysisKeys.length === 1 ? `, all with ${cov.analysisKeys[0]}` : cov.analysisKeys.length > 1 ? `. Mixed engine settings (${cov.analysisKeys.join('; ')}): figures are not strictly comparable` : ''}.
        </p>
      </section>

      <section className="card" data-testid="card-missed">
        <h2>Missed tactical chances</h2>
        {missed.available === 0 ? (
          <p className="metric-empty">No tactical chances were found in the analysed games for this period.</p>
        ) : (
          <>
            {missed.clear.available > 0 ? (
              <p className="metric-line" data-testid="missed-clear">
                <span className="metric-value">{missed.clear.missed} of {missed.clear.available}</span>
                <span className="metric-pct">{formatPct(missed.clear.rate)}</span>
                <span className="metric-range">chances with one clearly best move were never taken, plausible range {formatPct(missed.clear.interval!.lo)}–{formatPct(missed.clear.interval!.hi)}</span>
              </p>
            ) : (
              <p className="metric-empty" data-testid="missed-clear">No chance with one clearly best move was found in these games.</p>
            )}
            <p className="definition-small">A chance: one move beats every other by 20 points or more. Counted once.</p>
            {missed.undecided.available > 0 && (
              <p data-testid="missed-undecided">While the game was still open: {missed.undecided.missed} of {missed.undecided.available} chances were answered with a move other than the engine’s first choice ({formatPct(missed.undecided.rate)}).</p>
            )}
            <p data-testid="missed-all">Counting every chance, including those in positions already won: {missed.missed} of {missed.available} cost 10 points or more ({formatPct(missed.rate)}).</p>
            {missed.missed > 0 && <a href={href('progress/game-events', { kind: 'missed', period })} data-testid="view-missed">View the {missed.missed} positions</a>}
          </>
        )}
        <p className="definition-small">A chance is a position on your move where the engine’s best line mates, or ends at least two points of material up on where things stood before the opponent’s last move (so simply taking a piece back is not counted). The first figure counts chances where the best line scored under {UNDECIDED_BELOW}% (the game was still open) and you played something other than the engine’s first choice. In a position that is already won a miss barely registers, which is why the second figure looks kinder. Chances are only looked for at your own moves; {periodLabel}.</p>
      </section>

      <section className="card" data-testid="card-clock">
        <h2>Errors when short of time</h2>
        {clock.enough ? (
          <p>
            Moves begun with under 10% of the starting time left: {clock.low.errors} major errors in {clock.low.decisions} decisions ({((100 * clock.low.errors) / clock.low.decisions).toFixed(1)} per 100).
            Otherwise: {clock.normal.errors} in {clock.normal.decisions} ({((100 * clock.normal.errors) / clock.normal.decisions).toFixed(1)} per 100).
          </p>
        ) : (
          <p className="metric-empty" data-testid="clock-insufficient">Insufficient data: {clock.low.decisions} moves begun with under 10% of the starting time left and {clock.normal.decisions} otherwise; at least {CLOCK_MIN_DECISIONS} are needed in each group before the two are compared.</p>
        )}
        <p className="definition-small">Clock times come from the game file; {clock.noClock} analysed game{clock.noClock === 1 ? ' has' : 's have'} no clock data and {clock.noClock === 1 ? 'is' : 'are'} left out; {periodLabel}. Only undecided positions are compared (expected score 10 to 90 before the move).{clock.unmeasured > 0 ? ` ${clock.unmeasured} game${clock.unmeasured === 1 ? ' is' : 's are'} not measured yet.` : ''}</p>
      </section>
    </>
  );
}

function eventsFor(games: GameRecord[], kind: string, sinceDate: string | undefined, span: string | null, cohort: string | null): { title: string; rows: EventRef[] } {
  // The deep dive's tactics (ADR-062): "motif:against:hanging", "motif:missed:fork", "motif:taken:pin".
  if (kind.startsWith('motif:')) {
    const [, side, motif] = kind.split(':');
    const evs = motifEvents(cohortGames(games, cohort === 'all' ? 'all' : 'rapid')).filter((e) => e.motif === motif && (side === 'against' ? e.side === 'against' : e.side === 'for' && e.taken === (side === 'taken')));
    const name = MOTIF_NAME[motif as Motif] ?? 'Tactics';
    return { title: side === 'against' ? `${name}: against you` : `${name}: chances ${side}`, rows: evs.map((e) => ({ game: e.game, event: e.event })) };
  }
  if (kind === 'missed') return { title: 'Missed tactical chances', rows: missedOpportunities(games, { sinceDate }).events };
  if (kind === 'early') return { title: 'Early blunders in rapid games', rows: earlyBlunderGames(games, { timeClass: 'rapid', sinceDate }).events };
  if (kind === 'errors') return { title: 'Major errors', rows: majorErrors(games, { sinceDate }).events };
  // Rated rapid games, as on the Progress cards (ADR-061); "span=trend" is the last 40 of them.
  const all = rapidRows(games);
  const rows = span === 'trend' ? all.slice(-40) : all;
  if (kind === 'rapid-errors') return { title: 'Big mistakes in rated rapid games', rows: rows.filter((r) => r.analysed).flatMap((r) => r.game.analysis!.events.filter((e) => e.majorError).map((event) => ({ game: r.game, event }))) };
  if (kind === 'rapid-chances') return { title: 'Clear chances missed', rows: chanceList(rows).filter((c) => !c.chance.taken).map((c) => ({ game: c.row.game, event: c.chance.event })) };
  if (kind.startsWith('phase:')) {
    const p = byPhase(rows).find((x) => x.key === kind.slice(6));
    return { title: `Big mistakes, ${p?.label.toLowerCase() ?? 'by move'}`, rows: p?.events ?? [] };
  }
  if (kind.startsWith('label:')) {
    const t = byType(rows).find((x) => x.label === kind.slice(6));
    return { title: `Big mistakes: ${t ? LABEL_TEXT[t.label] : 'by type'}`, rows: t?.events ?? [] };
  }
  return { title: 'Positions', rows: [] };
}

export function GameEventsList({ route, sinceDateOf }: { route: Route; sinceDateOf: (period: string) => string | undefined }) {
  const games = useGames();
  const kind = route.query.get('kind') ?? 'errors';
  const period = route.query.get('period') ?? 'all';
  if (!games) return <div className="page"><p className="muted">Loading</p></div>;
  const { title, rows } = eventsFor(games, kind, sinceDateOf(period), route.query.get('span'), route.query.get('c'));
  const back = route.query.get('back');
  const [bp, bq = ''] = (back ?? 'progress').split('?');
  const backLabel = back ? (DEEP_AREAS.find((a) => bp === `progress/deep/${a.key}`)?.title ?? 'Back') : 'Progress';
  return (
    <div className="page" data-testid="game-events">
      <a className="back" href={href(bp!, bq ? Object.fromEntries(new URLSearchParams(bq)) : undefined)}>{backLabel}</a>
      <h1>{title}</h1>
      <p className="muted">{rows.length} position{rows.length === 1 ? '' : 's'} from your games, newest first. These are exactly the rows behind the number.</p>
      <ul className="attempt-list">
        {rows.slice().sort((a, b) => (a.game.endDate < b.game.endDate ? 1 : -1)).map(({ game, event }) => (
          <li key={`${game.id}:${event.ply}`}>
            <a href={href(`progress/game-event/${game.id}/${event.ply}`)} data-testid="event-row">
              <span className="concept-name">Move {Math.floor(event.ply / 2) + 1}: {event.playedSan} (engine: {event.bestSan})</span>
              <span className="concept-meta">{game.endDate}, {game.timeClass} vs {game.opponent}; expected score {Math.round(event.bestWp)}% to {Math.round(event.playedWp)}%{event.errorLabel ? `; ${LABEL_TEXT[event.errorLabel]}` : ''}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What the analysis found in a move from a game, as a short heading and a sentence. */
function whatHappened(event: EventRef['event']): { title: string; detail: string; tone: 'bad' | 'mid' | 'good' } {
  const cap = (t: string) => t[0]!.toUpperCase() + t.slice(1);
  const chance = event.opportunity ? ` The best line ${event.opportunity === 'mate' ? 'forces mate' : 'wins material'}${event.missed ? '; it was missed' : '; you found it'}.` : '';
  if (event.majorError) return { title: cap(LABEL_TEXT[event.errorLabel ?? 'unclassified']), detail: `Expected score fell by ${Math.round(event.loss)} points.${chance}`, tone: 'bad' };
  if (event.target) {
    return {
      title: event.target === 'mate' ? 'Allowed a short mate' : 'Lost material in a short line',
      detail: `The best move avoided it. Expected score moved by ${Math.round(event.loss)} points: an early blunder, not a big mistake.${chance}`,
      tone: 'mid',
    };
  }
  return { title: event.opportunity && !event.missed ? 'You found it' : 'Not a big mistake', detail: chance.trim(), tone: event.opportunity && !event.missed ? 'good' : 'mid' };
}

/**
 * One move from one of the learner's games (ADR-069, owner, 2026-12-01).
 *
 * Reached from "Next up" it is asked first, like any other position: "should first be a test
 * to see if you get it, like the other puzzles". The move is played, the result stands with its
 * lines (the same drill as "Find the move you missed"), and only then comes what happened in
 * the game. Reached from a list of the positions behind a number it opens on what happened,
 * with the test one tap away.
 *
 * What happened is laid out as the two moves side by side with a bar each, one line of what the
 * analysis found, and the clock and the game as small facts. "Not established: why the move was
 * played" is gone (the owner: "we should remove the 'Not established' section"); the app still
 * does not guess why.
 */
export function GameEventView({ gameId, ply, ask = false }: { gameId: string; ply: number; ask?: boolean }) {
  const games = useGames();
  const [asking, setAsking] = useState(ask);
  if (!games) return <div className="page"><p className="muted">Loading</p></div>;
  const game = games.find((g) => g.id === gameId);
  const event = game?.analysis?.events.find((e) => e.ply === ply) ?? game?.measure?.events.find((e) => e.ply === ply);
  if (!game || !event) return <div className="page"><a className="back" href={href('progress/all')}>Statistics</a><p>Position not found.</p></div>;
  const mins = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  if (asking) {
    return (
      <RunFrame testid="game-event-ask" back={{ href: href('progress'), label: 'Progress' }} title="From your game">
        <KeepLast>
          <OwnGameDrill key={`${game.id}:${event.ply}`} drill={{ game, event, id: `game:${game.id}:${event.ply}` }} sessionId={null} nextLabel="In the game" onDone={() => setAsking(false)} />
        </KeepLast>
      </RunFrame>
    );
  }
  const what = whatHappened(event);
  const same = event.playedSan === event.bestSan;
  const bar = (wp: number) => <span className="ev-bar" aria-hidden="true"><i style={{ width: `${Math.max(2, Math.min(100, Math.round(wp)))}%` }} /></span>;
  return (
    <div className="page game-event" data-testid="game-event">
      <a className="back" href={href(ask ? 'progress' : 'progress/all')}>{ask ? 'Progress' : 'Statistics'}</a>
      <div>
        <p className="kicker">{shortDate(game.endDate)} · {game.timeControl} {game.timeClass} · vs {game.opponent}{game.result ? ` · ${game.result}` : ''}</p>
        <h1>Move {Math.floor(event.ply / 2) + 1}, {game.color === 'white' ? 'White' : 'Black'} to move</h1>
      </div>
      <Board fen={event.fen} orientation={game.color} movable={null}
        arrows={same ? [{ uci: event.best, who: 'best' as const }] : [{ uci: event.played, who: 'game' as const }, { uci: event.best, who: 'best' as const }]} />
      <div className="ev-moves" data-testid="ev-moves">
        <div className="ev-move is-game">
          <span className="ev-who">You played</span>
          <strong>{event.playedSan}</strong>
          <span className="ev-wp">{Math.round(event.playedWp)}%</span>
          {bar(event.playedWp)}
          {event.refutation && <span className="ev-line">Then {event.refutation}</span>}
        </div>
        {!same && (
          <div className="ev-move is-best">
            <span className="ev-who">Best</span>
            <strong>{event.bestSan}</strong>
            <span className="ev-wp">{Math.round(event.bestWp)}%</span>
            {bar(event.bestWp)}
            {event.bestLine && <span className="ev-line">{event.bestLine}</span>}
          </div>
        )}
      </div>
      <div className={`ev-what is-${what.tone}`} data-testid="ev-what">
        <strong>{what.title}</strong>
        {what.detail && <p>{what.detail}</p>}
      </div>
      <p className="ev-facts">
        {event.clock !== null && <span>{mins(event.clock)} left on your clock</span>}
        {game.url && <a href={game.url} target="_blank" rel="noreferrer">Open the game</a>}
      </p>
      <div className="actions">
        <button className="primary big" data-testid="ev-try" onClick={() => setAsking(true)}>{ask ? 'Try it again' : 'Try the position'}</button>
        {event.drill && <a className="button big" href={href('practice/run', { mode: 'own' })}>More positions from your games</a>}
      </div>
      <details className="more">
        <summary>About this analysis</summary>
        <p className="muted small">{game.url ? `A game fetched from ${game.source === 'lichess' ? 'Lichess' : 'Chess.com'}` : 'An imported game'}, analysed on this device: {game.analysisKey}.</p>
      </details>
    </div>
  );
}

/**
 * One position from the learner's own game where the engine found a single clearly best move.
 * After the answer the three moves stand side by side: the one just tried, the one played in
 * the game and the best one, each with what follows it (see ./Lines.tsx).
 */
export function OwnGameDrill({ drill, sessionId, onDone, nextLabel, context = 'review', onRecorded, topic }: { drill: DrillPosition; sessionId: string | null; onDone: () => void;
  /** Asked by the topic's name after its lesson (ADR-083): the task and the game it is from are said before the move; the answer is kept as named, with the topic. */
  topic?: { conceptId: string; task: string };
  /** Where it is asked: the day's practice part asks it as new ('apply', ADR-074); elsewhere it is recorded as it always was. */
  context?: AttemptContext; onRecorded?: (a: Attempt) => void; /** What the button after the result says when something other than the next position follows. */ nextLabel?: string }) {
  const db = useDb();
  useFocusMode();
  const stage = useItem(onDone);
  const { game, event } = drill;
  const [result, setResult] = useState<{ ok: boolean; playedSan: string | null; shown: boolean } | null>(null);
  useScreenChange(`${drill.id}|${!!result}`);
  const armed = useArmed();
  const [resetKey, setResetKey] = useState(0);
  const [checking, setChecking] = useState(false);
  const [other, setOther] = useState<'worse' | 'not-faulted' | 'unchecked' | null>(null);
  const started = useRef(Date.now());
  // The move he tried, what the engine answers to it, and what it leaves him with.
  const [mine, setMine] = useState<{ uci: string; pv: string[]; wp: number | null } | null>(null);
  // A second go is practice and is never recorded.
  const recorded = useRef(false);
  const [retrying, setRetrying] = useState(false);
  function retry() {
    setRetrying(true);
    setResult(null);
    setOther(null);
    setMine(null);
    setResetKey((k) => k + 1);
  }

  async function record(uci: string | null, shown: boolean) {
    const pos = positionFromFen(event.fen);
    const ok = !!uci && sameMove(pos, uci, event.best);
    // Another move is not a failure until something shows it is worse. The built-in engine is
    // asked; within ten points of the stored best move, or with no answer, nothing is recorded
    // against it.
    let other: 'worse' | 'not-faulted' | 'unchecked' | null = null;
    if (uci && !ok) {
      setChecking(true);
      const line = await bestLineFor(fenOf(applyUci(pos, uci)));
      setChecking(false);
      setMine({ uci, pv: line?.pv.slice(0, 10) ?? [], wp: line ? 100 - line.wp : null });
      other = !line ? 'unchecked' : 100 - line.wp >= event.bestWp - 10 ? 'not-faulted' : 'worse';
    } else if (uci) setMine({ uci, pv: [], wp: null });
    setOther(other);
    setResult({ ok, playedSan: uci ? sanOf(pos, uci) : null, shown });
    setResetKey((k) => k + 1);
    if (recorded.current) return;
    recorded.current = true;
    const a = await recordAttempt(db, {
      sessionId, context, exerciseId: drill.id, exerciseKind: 'own-game', contentVersion: game.analysisKey ?? 'unanalysed',
      conceptId: topic?.conceptId ?? null, themes: [], rating: null, ts: Date.now(), elapsedMs: Date.now() - started.current, firstMove: uci, played: uci ? [uci] : [],
      mistakes: other === 'worse' ? 1 : 0, hints: shown ? 1 : 0, outcome: shown ? 'assisted' : ok ? 'success' : other === 'worse' ? 'fail' : 'skipped', acceptedAlternative: false,
      ...(topic ? { named: true as const } : {}),
    });
    onRecorded?.(a);
  }

  const lines = useMemo(() => {
    if (!result) return [];
    const bestPv = ucisOfSanLine(event.fen, event.bestLine ?? '');
    const afterBest = bestPv[0] && sameMove(positionFromFen(event.fen), bestPv[0], event.best) ? bestPv.slice(1) : [];
    // What followed the move from the game is on record when the move was an error; otherwise it is asked for when the line is opened.
    let afterGame: string[] | null = null;
    try {
      const pv = event.refutation ? ucisOfSanLine(fenAfter(event.fen, [event.played]), event.refutation) : [];
      afterGame = pv.length ? pv : null;
    } catch {
      afterGame = null;
    }
    const candidates: Candidate[] = [
      ...(mine ? [{ who: 'you' as const, uci: mine.uci, score: mine.wp, pv: mine.pv }] : []),
      { who: 'game', uci: event.played, score: event.playedWp, pv: afterGame },
      { who: 'best', uci: event.best, score: event.bestWp, pv: afterBest },
    ];
    return mergeLines(event.fen, candidates);
  }, [result, mine, event]);
  useOtherMovesAhead(event.fen);
  const shown = useResultLines(result ? event.fen : null, lines, { me: game.color, compare: true });
  const worseBy = mine?.wp === null || mine?.wp === undefined ? null : event.bestWp - mine.wp;
  const head = !result ? null
    : result.ok ? { text: 'Correct.', mark: '★', tone: 'good' }
      : result.shown ? { text: 'Shown.', mark: null, tone: 'mid' }
        : other === 'worse' ? { text: 'Missed.', mark: worseBy !== null && worseBy < 20 ? '?' : '??', tone: 'bad' }
          : other === 'not-faulted' ? { text: 'About as good.', mark: '✓', tone: 'good' }
            : { text: 'Could not be checked: not scored.', mark: null, tone: 'mid' };
  const onMine = !!shown.selected?.who.includes('you') && shown.step === 1;
  // The best move, once it has been shown (asked for, or after a move that was worse), is
  // played by hand before the run goes on (owner, 2026-11-17; ADR-058). A move that was not
  // faulted owes nothing, and neither does the position gone back to with "Last".
  const owes = !!result && !result.ok && (result.shown || other === 'worse') && !stage.last;
  useFlaggable(result ? { id: drill.id, kind: 'own-game' } : null);

  return (
    <section className="puzzle" data-testid="own-drill" data-expected={result ? '' : event.best} data-done={!!result} data-named={topic ? 'true' : undefined}>
      <Board
        fen={shown.board ? shown.board.fen : event.fen} orientation={game.color} movable={result ? shown.board?.turn ?? null : checking ? null : game.color}
        lastMove={shown.board ? shown.board.lastMove : null} marks={shown.board?.marks ?? []} arrows={shown.board?.arrows ?? []} line={shown.board?.line ?? null}
        badge={onMine && mine && head?.mark ? { square: mine.uci.slice(2, 4), text: head.mark, tone: head.tone as 'good' | 'mid' | 'bad' } : null}
        // Once it is answered the board is for trying moves on (see ./Lines.tsx).
        onMove={(u) => (result ? shown.play(u) : void record(u, false))} resetKey={resetKey} flash={result && !result.shown ? `${result.ok ? 'right' : other === 'worse' ? 'wrong' : 'none'}:${drill.id}:${retrying}` : null}
      />
      <div className="say" aria-live="polite">
        {!result && (topic ? (
          <Ask
            title={topic.task}
            meta={checking ? 'Checking your move with the engine' : <>{`${game.color === 'white' ? 'White' : 'Black'} to move. ${gameRef(game.endDate, event.ply, game.timeClass)}.`}{retrying && <span data-testid="own-retry-note"> Second go.</span>}</>}
          />
        ) : (
          <Ask
            title={`${game.color === 'white' ? 'White' : 'Black'} to move`}
            meta={checking ? 'Checking your move with the engine' : retrying ? <span data-testid="own-retry-note">Second go.</span> : undefined}
          />
        ))}
        {result && head && (
          <div className="result" data-testid="own-verdict" data-ok={result.ok}>
            <p className="result-head">
              {head.mark && <span className={`grade-mark is-${head.tone}`} aria-hidden>{head.mark}</span>}
              {/* Where the position is from is said only now, under the verdict. */}
              <ResultTitle about={`${gameRef(game.endDate, event.ply, game.timeClass)}.${retrying ? ' Second go.' : ''}`}><strong>{head.text}</strong></ResultTitle>
              {!result.ok && !owes && <button className="result-side" data-testid="own-retry" disabled={!armed} onClick={retry}>Try again</button>}
            </p>
            {shown.chips}
            {shown.ribbon}
            {shown.note}
          </div>
        )}
      </div>
      <div className="actions dock">
        {!result && <button disabled={!armed} onClick={() => void record(null, true)}>Show the answer</button>}
        {owes && <button className="primary" data-testid="own-retry" disabled={!armed} onClick={retry}>{result?.shown ? 'Play it yourself' : 'Try again'}</button>}
        {result && !owes && <button className="primary" data-testid="own-next" disabled={!armed} onClick={stage.next}>{stage.nextLabel ?? nextLabel ?? 'Next'}</button>}
      </div>
    </section>
  );
}

/** Own-game positions that were never drilled or are due again. */
export function OwnGameRun({ learner, onFinished }: { learner: Learner; onFinished: () => void }) {
  const games = useGames();
  const now = useNow();
  const due = useDueReviews(learner.reviews, now);
  const queue = useRef<DrillPosition[] | null>(null);
  const [i, setI] = useState(0);
  // Fixed once it has something in it; while it is empty (games still being analysed) it may fill.
  if ((queue.current === null || (queue.current.length === 0 && i === 0)) && games && learner.ready) {
    // A position is one item whichever exercise asked it (see src/schedule/position.ts).
    const queued = new Set(learner.reviews.map((r) => r.itemId));
    const dueIds = new Set(due.map((d) => d.itemId));
    queue.current = drillPositions(games).filter((d) => !queued.has(reviewKey(d.id)) || dueIds.has(reviewKey(d.id)));
  }
  useRunNote(queue.current && queue.current.length - i > 0 ? `${queue.current.length - i} left` : null);
  if (!queue.current) return <p className="muted">Loading</p>;
  const drill = queue.current[i];
  return (
    <KeepLast>
      {drill ? <OwnGameDrill key={drill.id} drill={drill} sessionId={null} onDone={() => setI(i + 1)} /> : (
        <div className="empty" data-testid="own-done">
          <p>{queue.current.length === 0 ? 'No positions from your games are waiting.' : `Worked through ${queue.current.length} position${queue.current.length === 1 ? '' : 's'} from your games.`}</p>
          <div className="actions"><button className="primary" onClick={onFinished}>Done</button></div>
        </div>
      )}
    </KeepLast>
  );
}

const SYNC_TEXT: Record<string, (site: string) => string> = {
  ok: () => 'up to date',
  offline: (site) => `could not reach ${site} (offline)`,
  'rate-limited': (site) => `${site} asked us to slow down`,
  'not-found': (site) => `${site} does not know this username`,
  error: (site) => `${site} returned an error`,
};

/** Automatic import from Chess.com or Lichess (ADR-103). Shown under "Your data". */
export function GamesImport() {
  const db = useDb();
  const games = useGames();
  const sync = useSyncState();
  const [site, setSite] = useState<GamesSite>('chess.com');
  const [username, setUsername] = useState('');
  const [saved, setSaved] = useState('');
  const [lastSync, setLastSync] = useState<{ at: number; status: string; added: number } | null>(null);
  // What was typed before the stored name arrived is kept: the stored name only fills an untouched field.
  const typed = useRef(false);

  useEffect(() => {
    void getMeta<string>(db, 'chesscom.username').then((u) => {
      const linked = linkedAccount(u);
      if (!typed.current) {
        setUsername(linked?.name ?? '');
        if (linked) setSite(linked.site);
      }
      setSaved(linked ? storedName(linked.site, linked.name) : '');
    });
  }, [db]);
  useEffect(() => {
    void getMeta<{ at: number; status: string; added: number }>(db, 'chesscom.lastSync').then((l) => setLastSync(l ?? null));
  }, [db, sync.last, sync.syncing]);

  const wanted = username.trim() ? storedName(site, username) : '';
  const savedSite = SITE_LABEL[linkedAccount(saved)?.site ?? site];
  async function saveUsername() {
    await setMeta(db, 'chesscom.username', wanted);
    setSaved(wanted);
    if (wanted) void runSyncRound(db, true);
  }
  const analysed = games?.filter((g) => g.analysis).length ?? 0;
  return (
    <section className="card" data-testid="card-games-import" data-sync={sync.syncing ? 'syncing' : (lastSync?.status ?? 'never')} data-analysing={sync.analysing ? 'yes' : 'no'}>
      <h2>Your games</h2>
      <p data-testid="games-count">{games?.length ?? 0} games on this device, {analysed} analysed.</p>
      <div className="site-choice" role="group" aria-label="Where you play" data-testid="games-site">
        {(['chess.com', 'lichess'] as const).map((s) => (
          <button key={s} type="button" aria-pressed={site === s} data-testid={`games-site-${s === 'lichess' ? 'lichess' : 'chesscom'}`} onClick={() => { typed.current = true; setSite(s); }}>{SITE_LABEL[s]}</button>
        ))}
      </div>
      <label className="field">
        <span>{SITE_LABEL[site]} username</span>
        <input type="text" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={username} data-testid="chesscom-username" onChange={(e) => { typed.current = true; setUsername(e.target.value); }} />
      </label>
      <div className="actions">
        {wanted !== saved && <button className="primary" data-testid="save-username" onClick={() => void saveUsername()}>{wanted ? 'Save and fetch my games' : 'Stop fetching'}</button>}
        {saved && wanted === saved && <button data-testid="sync-now" disabled={sync.syncing} onClick={() => void runSyncRound(db, true)}>Check {savedSite} now</button>}
      </div>
      <p className="definition-small" data-testid="sync-status" role="status">
        {!saved
          ? 'Your ratings and games are fetched from Chess.com or Lichess and analysed on this device.'
          : sync.syncing
            ? `Checking ${savedSite}`
            : lastSync
              ? `Last checked ${new Date(lastSync.at).toLocaleString()}: ${SYNC_TEXT[lastSync.status]?.(savedSite) ?? lastSync.status}${lastSync.added ? `, ${lastSync.added} new game${lastSync.added === 1 ? '' : 's'}` : ''}.`
              : 'Not checked yet.'}
        {sync.analysing ? ` Analysing games on this device: ${sync.analysing.done} of ${sync.analysing.total} done.` : ''}
        {sync.engineError ? ` The in-app engine could not start (${sync.engineError}).` : ''}
      </p>
      <p className="definition-small">Changing the account removes the games fetched for the previous one.</p>
    </section>
  );
}

/** "Chess.com" or "Lichess": where the current ratings were read. */
export const siteOf = (r: RatingSnapshot | null): string => (r?.site === 'lichess' ? 'Lichess' : 'Chess.com');

/** Current ratings as the linked site reports them, when the automatic check has run. */
export function useLiveRatings(): RatingSnapshot | null {
  const db = useDb();
  const sync = useSyncState();
  const [r, setR] = useState<RatingSnapshot | null>(null);
  useEffect(() => {
    void getMeta<RatingSnapshot>(db, 'chesscom.ratings').then((x) => setR(x ?? null));
  }, [db, sync.last]);
  return r;
}
