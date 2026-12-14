import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useMemo, useState } from 'react';
import { isAdminLike } from '../account/role';
import { href, type Route } from '../app/router';
import { type Learner, useDb, useDueReviews, useNow, usePool } from '../app/store';
import { applyUci, positionFromFen, sanOf } from '../chess/rules';
import { CONCEPT_BY_ID, courseSize, LESSON_BY_ID, THEMES } from '../content';
import { getMeta } from '../db/db';
import type { Attempt } from '../db/types';
import { clockLeft } from '../games/metrics';
import { lossRateLines } from '../games/playout';
import { earlyErrorLines, movesText } from '../openings/run';
import type { GameRecord } from '../games/types';
import { withdrawnControls } from '../games/sense';
import { retention, unseenAccuracy } from '../metrics/metrics';
import { startRun } from '../puzzles/run';
import {
  activityDays, byPhase, chanceList, conceptCells, earlyRate, errorRatio, type GameRow, markBlocks, type Mark, momentsOf, nextAction, ownMoveMarks, puzzleMarks, rapidRows,
  rateOfMarks, rollingErrors, senseMarks, trainingIndex, trainingStartOf,
} from '../progress/series';
import { Board } from './Board';
import { BarList, BlockChart, CELL_TEXT, ConceptGrid, DayBars, GameSquares, Legend, LineChart, MarkStrip, RangeRows, shortDate, type Square } from './charts';
import { GameCards, useGames, useLiveRatings } from './Games';
import { MORE_PAGES } from './ProgressMore';
import { useTrainedDays } from './Home';
import { lastDays, streakOf } from '../progress/streak';
import { SINCE, type SinceRow, sinceStart, type Tally } from '../progress/since';
import { GOALS, type Goal, goalsOf } from '../progress/goals';
import { localDate } from '../schedule/session';
import { learnedCount } from '../learn/labels';
import { levelBefore } from '../metrics/metrics';
import { DeepSection } from './ProgressDeep';
import { PuzzlePlayer } from './PuzzlePlayer';

/** Lower bound as a local date string for date-keyed game metrics (the positions lists still take a period). */
export function sinceDateOf(period: string): string | undefined {
  const days = period === '7' ? 7 : period === '30' ? 30 : null;
  if (days === null) return undefined;
  const d = new Date(Date.now() - days * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const pctText = (x: number | null) => (x === null ? '–' : `${Math.round(100 * x)}%`);
export const rangeText = (r: { lo: number; hi: number }) => `95% range ${Math.round(100 * r.lo)}–${Math.round(100 * r.hi)}%`;
export const per100 = (x: number) => (100 * x).toFixed(1);
export const RESULT_WORD = { win: 'Win', draw: 'Draw', loss: 'Loss' } as const;
export const colourWord = (c: 'white' | 'black') => (c === 'white' ? 'White' : 'Black');
export const signed = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x)}`;
const PROVISIONAL_N = 20;

/** Everything the overview and the detail screens share, computed once per change. */
export function useProgress(learner: Learner) {
  const games = useGames();
  const now = useNow();
  const rows = useMemo(() => (games ? rapidRows(games) : []), [games]);
  const start = useMemo(() => trainingStartOf(learner.attempts), [learner.attempts]);
  const withdrawn = useMemo(() => withdrawnControls(games ?? []), [games]);
  return { games, rows, start, tIdx: trainingIndex(rows, start), now, withdrawn };
}

const CLASS_NAME: Record<string, string> = { rapid: 'Rapid', blitz: 'Blitz', bullet: 'Bullet', daily: 'Daily', unknown: 'Other' };
const half = (x: number) => `${Math.floor(x)}${x % 1 ? '½' : ''}`.replace(/^0½$/, '½');

/** Games won against what the ratings predicted (ADR-095): a bar for the wins, a mark for the prediction. */
function SinceBar({ label, t, was }: { label: string; t: Tally; was?: boolean }) {
  // No game with a rating and a result to count: no bar to draw.
  if (t.games === 0) return null;
  const text = `${label}: won ${half(t.won)} of ${t.games} · ratings said ${t.predicted.toFixed(1)}`;
  return (
    <div className={`since-bar${was ? ' is-was' : ''}`} data-won={t.won} data-predicted={t.predicted.toFixed(1)} data-games={t.games}>
      <div className="since-track" aria-hidden="true"><i style={{ width: `${(t.won / t.games) * 100}%` }} /><b style={{ left: `${(t.predicted / t.games) * 100}%` }} /></div>
      <small>{text}</small>
    </div>
  );
}

/** The goals of the play-out and the opening run (ADR-097): the number before, the goal, and the next 20 games toward it. */
function GoalsCard({ goals }: { goals: Goal[] }) {
  return (
    <section className="pcard is-static goals-card" data-testid="goals-card">
      <div className="weeks-head"><span className="pcard-title">Your goals</span><span className="pcard-sub">over {GOALS.GAMES} games</span></div>
      {goals.map((g) => {
        const n = g.since.games;
        const so = g.kind === 'loss' ? (g.since.per40 === null ? null : g.since.per40.toFixed(1)) : n > 0 ? `${g.since.early} of ${n}` : null;
        return (
          <div key={g.kind} className={`goal-row${g.met === true ? ' is-met' : g.met === false ? ' is-missed' : ''}`} data-testid={`goal-${g.kind}`} data-met={g.met === null ? 'open' : String(g.met)}>
            <p className="goal-name">
              <strong>{g.kind === 'loss' ? 'Material lost to a move' : 'Big errors by move 10'}</strong>
              <span>{g.kind === 'loss' ? `${g.timeClass === 'blitz' ? '5-minute' : '10-minute'} games` : `${g.side === 'white' ? 'White' : 'Black'} after ${movesText(g.prefix)}`}</span>
            </p>
            <p className="goal-nums" data-testid={`goal-${g.kind}-nums`}>
              {g.kind === 'loss'
                ? <><b>{g.before.per40.toFixed(1)}</b> → <b>{g.target.toFixed(1)}</b> per 40 moves</>
                : <><b>{g.before.early}</b> → <b>{g.target}</b> of {GOALS.GAMES} games</>}
            </p>
            <div className="goal-track" role="img" aria-label={`${n} of ${GOALS.GAMES} games played`}><i style={{ width: `${(100 * Math.min(n, GOALS.GAMES)) / GOALS.GAMES}%` }} /></div>
            <p className="goal-so" data-testid={`goal-${g.kind}-so`}>
              {n} of {GOALS.GAMES} games{so !== null && ` · ${g.met === null ? 'so far' : 'in them'} ${so}`}
              {g.met === true && <b className="goal-met"> · Reached</b>}
              {g.met === false && <b className="goal-missed"> · Not reached</b>}
            </p>
          </div>
        );
      })}
    </section>
  );
}

/** Since you started training (ADR-095): every time control played since, both ways. */
function SinceCard({ rows, start }: { rows: SinceRow[]; start: string }) {
  return (
    <section className="pcard is-static since" data-testid="since-card">
      <div className="weeks-head"><span className="pcard-title">Since you started training</span><span className="pcard-sub">{shortDate(start)}</span></div>
      {rows.map((r) => (
        <div key={r.timeClass} className="since-row" data-testid={`since-${r.timeClass}`}>
          <p className="since-head">
            <strong>{CLASS_NAME[r.timeClass]}</strong>
            <span data-testid={`since-rating-${r.timeClass}`}>{r.from !== null && `${r.from} → `}<b>{r.to}</b>{r.from !== null && ` ${signed(r.to - r.from)}`}</span>
            {r.since.games < SINCE.FEW && <span className="since-few">few games</span>}
          </p>
          <SinceBar label="Since" t={r.since} />
          {r.before && <SinceBar label={`${r.before.games} before`} t={r.before} was />}
        </div>
      ))}
    </section>
  );
}

/** The squares of the early-blunder strip for some rows. */
export function squaresOf(rows: GameRow[]): Square[] {
  return rows.map((r) => ({
    filled: !!r.early.event,
    pending: !r.early.measured,
    label: `Game ${r.index}, ${shortDate(r.game.endDate)}: ${!r.early.measured ? 'not measured yet' : r.early.event ? `early blunder on move ${Math.floor(r.early.event.ply / 2) + 1}` : 'no early blunder'}`,
  }));
}

/** Where training began inside a run of rows, as a position in it, or null. */
export const markerIn = (rows: GameRow[], tIdx: number | null) => (tIdx === null ? null : rows.findIndex((r) => r.index === tIdx) >= 0 ? rows.findIndex((r) => r.index === tIdx) : null);

function Card({ id, testid, title, value, sub, range, provisional, children, empty }: { id: string; testid: string; title: string; value?: ReactNode; sub?: ReactNode; range?: ReactNode; provisional?: boolean; children?: ReactNode; empty?: ReactNode }) {
  return (
    <a className="pcard" href={href(`progress/metric/${id}`)} data-testid={testid}>
      <span className="pcard-head"><span className="pcard-title">{title}</span><span className="chev" aria-hidden>›</span></span>
      {empty ? (
        <span className="pcard-empty">{empty}</span>
      ) : (
        <>
          <span className="pcard-value">{value}</span>
          {children}
          <span className="pcard-sub">{sub}</span>
          {(range || provisional) && <span className="pcard-range">{range}{provisional && <span className="tag">Provisional</span>}</span>}
        </>
      )}
    </a>
  );
}

function Section({ title, meta, tone, children }: { title: string; meta?: string; /** Whose numbers these are: each kind has its colour (ADR-069). */ tone?: 'games' | 'training' | 'learning'; children: ReactNode }) {
  return (
    <section className={`psec${tone ? ` is-${tone}` : ''}`}>
      <h2 className="psec-title">{title}{meta && <span className="psec-meta">{meta}</span>}</h2>
      {children}
    </section>
  );
}

/** Nothing practised yet (ADR-066): one card saying what will be here and how to begin, in place of a page of empty ones. */
function StartCard() {
  return (
    <section className="pcard is-static" data-testid="progress-start">
      <span className="pcard-title">Nothing to show yet</span>
      <a className="button primary" href={href('today')}>Start today’s training</a>
    </section>
  );
}

/** No games on the device and nobody's name to fetch them for: one row, in place of the game cards. */
function GamesRow({ linked }: { linked: boolean }) {
  if (linked) {
    return (
      <section className="pcard is-static" data-testid="progress-games-wait">
        <span className="pcard-title">Your games</span>
        <span className="pcard-empty">Your games are being read.</span>
      </section>
    );
  }
  return (
    <a className="pcard" href={href('account')} data-testid="progress-link-games">
      <span className="pcard-head"><span className="pcard-title">Your games</span><span className="chev" aria-hidden>›</span></span>
      <span className="pcard-empty">Link Chess.com or Lichess to see how you play in your own games.</span>
    </a>
  );
}

const mmss = (sec: number) => `${Math.floor(Math.round(sec) / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`;
const clockName = (base: number) => (base % 60 === 0 ? `${base / 60}-minute` : `${base}-second`);

/**
 * Progress (ADR-069). It was one page 6.6 screens long with 170 numbers on it. The overview is
 * now what a person follows: real games as the one filled block (the rating, its line, and one
 * sentence on early blunders), three tiles (the run of days, the puzzle level, the course),
 * the last four weeks, and one thing to look at. Every card that was here is under "All
 * statistics" (ProgressAll below), unchanged.
 */
export function ProgressHome({ learner }: { learner: Learner }) {
  const { games, rows, now, start } = useProgress(learner);
  const since = useMemo(() => sinceStart(games ?? [], start), [games, start]);
  const goals = useMemo(() => goalsOf(games ?? [], learner.attempts, localDate), [games, learner.attempts]);
  const db = useDb();
  const username = useLiveQuery(async () => (await getMeta<string>(db, 'chesscom.username')) ?? '', [db]);
  const due = useDueReviews(learner.reviews, now);
  const dueFromGames = due.filter((r) => r.itemId.startsWith('pos:') || r.itemId.startsWith('game:')).length;
  const trained = useTrainedDays(learner);
  const answered = learner.attempts.filter((a) => a.outcome !== 'skipped');
  const practised = answered.length > 0 || learner.events.length > 0;
  const pts = ratingPoints(rows);
  const last = pts[pts.length - 1];
  const twentyAgo = pts.length > 20 ? pts[pts.length - 21]!.y : null;
  const early = earlyView(rows);
  const shown = pts.slice(-30);
  const lo = Math.min(...shown.map((p) => p.y));
  const hi = Math.max(...shown.map((p) => p.y));
  const line = shown.map((p, i) => `${((i / Math.max(1, shown.length - 1)) * 116 + 2).toFixed(1)},${(40 - ((p.y - lo) / Math.max(1, hi - lo)) * 34).toFixed(1)}`).join(' ');
  const run = trained ? streakOf(trained, now) : null;
  const four = trained ? lastDays(trained, now, 28) : [];
  const week = learner.level.n > 0 ? learner.level.level - levelBefore(learner.attempts, learner.levelStart, now - 7 * 86_400_000) : 0;
  const learned = learnedCount(learner.statuses);
  // The same games as the block above: rated rapid.
  const clock = useMemo(() => clockLeft(rows.map((r) => r.game), 'rapid'), [rows]);
  const days = run?.current ?? 0;
  return (
    <div className="page progress overview" data-testid="progress-overview">
      <h1>Progress</h1>
      {learner.ready && !practised && <StartCard />}
      {last && (
        <a className="hero is-games" data-testid="games-hero" href={href('progress/games')}>
          <div className="hero-head"><p className="hero-kicker">In your games</p><span>rated rapid</span></div>
          <div className="games-hero-row">
            <div>
              <strong data-testid="overview-rating">{last.y}</strong>
              <span>{twentyAgo !== null ? `rating, ${last.y - twentyAgo >= 0 ? 'up' : 'down'} ${Math.abs(last.y - twentyAgo)} over 20 games` : `rating, ${pts.length} rated game${pts.length === 1 ? '' : 's'}`}</span>
            </div>
            {shown.length > 2 && <svg aria-hidden="true" width="120" height="44" viewBox="0 0 120 44"><polyline points={line} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          </div>
          {early.now.n > 0 && (
            <p className="games-hero-line" data-testid="overview-early">An early blunder in {early.now.k} of your last {early.now.n} games.{early.prev ? ` It was ${early.prev.k} in the ${early.prev.n} before.` : ''}</p>
          )}
        </a>
      )}
      {start && since.length > 0 && <SinceCard rows={since} start={start} />}
      {goals.length > 0 && <GoalsCard goals={goals} />}
      {games && games.length === 0 && !isAdminLike() && username !== undefined && <GamesRow linked={!!username} />}
      {practised && (
        <div className="ptiles" data-testid="overview-tiles">
          <div className="ptile is-streak" data-testid="overview-streak"><strong>{days}</strong><span>{days === 1 ? 'day' : 'days'} in a row{run && run.best > run.current ? `, best ${run.best}` : ''}</span></div>
          <a className="ptile is-level" data-testid="overview-level" href={href('progress/more/level')}><strong>{learner.level.level}</strong><span>puzzle level{week > 0 ? `, +${week} in a week` : ''}</span></a>
          <a className="ptile is-course" data-testid="overview-course" href={href('learn')}><strong>{learned}<i> / {courseSize(isAdminLike())}</i></strong><span>topics learned</span></a>
        </div>
      )}
      {practised && four.length > 0 && (
        <section className="pcard is-static weeks" data-testid="overview-weeks">
          <div className="weeks-head"><span className="pcard-title">Last four weeks</span><span className="pcard-sub">{four.filter((d) => d.done).length} of 28 days</span></div>
          <div className="weeks-grid" role="img" aria-label={`The last 28 days, ${four.filter((d) => d.done).length} of them trained`}>
            {four.map((d) => <span key={d.date} className={`${d.done ? 'is-done' : ''}${d.rest ? ' is-rest' : ''}${d.today ? ' is-today' : ''}`} />)}
          </div>
        </section>
      )}
      {clock && (
        // The time not used (ADR-072): of one time control, with its count; where the big mistakes fell says why it matters.
        <a className="pcard clock-card" data-testid="overview-clock" href={href('progress/games')}>
          <div className="weeks-head"><span className="pcard-title">Your clock in games</span><span className="pcard-sub">last {clock.games} {clockName(clock.base)} games</span></div>
          <p className="clock-line"><strong data-testid="clock-left">{mmss(clock.left)}</strong><span>left at the end, of {mmss(clock.base)} (median)</span></p>
          <p className="pcard-sub" data-testid="clock-facts">
            {clock.perMove < 10 ? clock.perMove.toFixed(1) : Math.round(clock.perMove)} seconds a move.
            {clock.errors.all > 0 && ` ${clock.errors.overHalf} of ${clock.errors.all} big mistakes came with more than half the time left.`}
            {clock.before && ` It was ${mmss(clock.before.left)} in the ${clock.before.games} games before.`}
          </p>
        </a>
      )}
      {games && games.length > 0 && <NextUp rows={rows} dueFromGames={dueFromGames} />}
      <ul className="rowlist" data-testid="overview-more">
        <li><a href={href('progress/all')} data-testid="all-stats"><span><strong>All statistics</strong><small>Games, openings, tactics, training</small></span><span className="chev" aria-hidden>›</span></a></li>
      </ul>
    </div>
  );
}

/** Every card and number Progress has: what the overview's "All statistics" opens. */
export function ProgressAll({ learner }: { learner: Learner }) {
  const { games, rows, tIdx, now, withdrawn } = useProgress(learner);
  const db = useDb();
  const username = useLiveQuery(async () => (await getMeta<string>(db, 'chesscom.username')) ?? '', [db]);
  // A card is shown once it has something in it (ADR-066): nobody is met by a page of "none yet".
  // A position opened and left unanswered is not practice: it must not swap the starting card for empty headings.
  const answered = learner.attempts.filter((a) => a.outcome !== 'skipped');
  const practised = answered.length > 0 || learner.events.length > 0;
  const trained = answered.some((a) => a.exerciseKind === 'sense' || a.exerciseKind === 'own-move' || a.exerciseKind === 'puzzle');
  return (
    // An index (ADR-075): each measure is one line with its number, coloured by what it is about;
    // its chart is on its own page, one tap away. It was eleven cards with a chart each, 6.6
    // screens long. "Next up" is on the overview and is not repeated here.
    <div className="page progress is-index" data-testid="progress-home">
      <a className="back" data-testid="stats-back" href={href('progress')}>Progress</a>
      <h1>All statistics</h1>
      {learner.ready && !practised && <StartCard />}
      {games && games.length > 0 && <RecentGames rows={rows} />}
      {games && games.length === 0 && (isAdminLike()
        ? <GameCards sinceDate={undefined} periodLabel="all time" period="all" />
        : username !== undefined && <GamesRow linked={!!username} />)}
      {rows.length > 0 && (
        <Section title="In your games" meta={`${rows.length} rated rapid`} tone="games">
          <EarlyCard rows={rows} tIdx={tIdx} />
          <RatingCard rows={rows} tIdx={tIdx} />
          <MistakesCard rows={rows} tIdx={tIdx} />
          <ChancesCard rows={rows} />
          <HowCard rows={rows} />
          {games && <LossRateCard games={games} />}
          {games && <EarlyErrorsCard games={games} />}
        </Section>
      )}
      {rows.length > 0 && (
        <Section title="Deep dive" meta="Openings, tactics, strategy" tone="games">
          <DeepSection />
        </Section>
      )}
      {trained && (
        <Section title="In training" meta="New positions only" tone="training">
          <SenseCard attempts={learner.attempts} kind="safe-or-not" withdrawn={withdrawn} />
          <OwnMoveCard attempts={learner.attempts} />
          <SenseCard attempts={learner.attempts} kind="chance-or-not" withdrawn={withdrawn} />
          <PuzzlesCard attempts={learner.attempts} />
        </Section>
      )}
      {practised && (
        <Section title="Learning" tone="learning">
          <ChecksCard learner={learner} now={now} />
          <ActivityCard attempts={learner.attempts} now={now} />
        </Section>
      )}
      <Section title="More">
        <ul className="rowlist" data-testid="progress-more">
          {MORE_PAGES.map((p) => (
            <li key={p.key}><a href={href(`progress/more/${p.key}`)} data-testid={`more-link-${p.key}`}>{p.title}<span className="chev" aria-hidden>›</span></a></li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

// The position is asked before anything about it is shown (owner, 2026-12-01), so the card names the moment and asks for the move.
const ACTION_TITLE = { early: 'Your latest early blunder: find a better move', biggest: 'The biggest mistake of your latest game: find a better move', chance: 'Your latest game had a chance: find it', clock: 'A move you made short of time: find a better one' } as const;

function NextUp({ rows, dueFromGames }: { rows: GameRow[]; dueFromGames: number }) {
  const a = nextAction(rows, dueFromGames);
  if (a.kind === 'review') {
    const g = a.row.game;
    return (
      <a className="pcard nextup" href={href(`progress/game-event/${g.id}/${a.moment.ply}`, { ask: '1' })} data-testid="next-up" data-kind={a.moment.kind}>
        <span className="pcard-title">Next up</span>
        <span className="nextup-what">{ACTION_TITLE[a.moment.kind]}</span>
        <span className="pcard-sub">Move {a.moment.move} · {g.result ? `${RESULT_WORD[g.result]} as ${colourWord(g.color)}` : colourWord(g.color)} · {shortDate(g.endDate)}</span>
        <span className="button primary nextup-go">Try the position</span>
      </a>
    );
  }
  if (a.kind === 'due') {
    return (
      <a className="pcard nextup" href={href('practice/run', { mode: 'review' })} data-testid="next-up" data-kind="due">
        <span className="pcard-title">Next up</span>
        <span className="nextup-what">Positions from your games are due again</span>
        <span className="pcard-sub">{a.count} due in review</span>
        <span className="button primary nextup-go">Review them</span>
      </a>
    );
  }
  return (
    <a className="pcard nextup" href={href('today')} data-testid="next-up" data-kind="none">
      <span className="pcard-title">Next up</span>
      <span className="nextup-what">Nothing to look at from your latest game</span>
      <span className="pcard-sub">No big mistake, early blunder or missed chance was found in it</span>
      <span className="button primary nextup-go">Today’s training</span>
    </a>
  );
}

export function GameRowLink({ row }: { row: GameRow }) {
  const g = row.game;
  const m = momentsOf(row);
  const early = row.early.event ? `Early blunder, move ${Math.floor(row.early.event.ply / 2) + 1}` : null;
  return (
    <a href={href(`progress/game/${g.id}`)} className="grow" data-testid="game-row">
      <span className={`result-mark is-${g.result ?? 'none'}`} aria-hidden>{g.result === 'win' ? 'W' : g.result === 'loss' ? 'L' : g.result === 'draw' ? 'D' : '·'}</span>
      <span className="grow-main">
        <span className="grow-title">{g.result ? RESULT_WORD[g.result] : 'No result'} as {colourWord(g.color)}<span className="muted"> · {shortDate(g.endDate)}</span></span>
        <span className="grow-meta">
          {row.analysed ? `${row.errors} big mistake${row.errors === 1 ? '' : 's'}` : 'Not analysed yet'}
          {early ? ` · ${early}` : m.some((x) => x.kind === 'chance') ? ' · A chance missed' : ''}
        </span>
      </span>
      <span className="grow-rating">
        {g.playerRating ?? '–'}
        {row.ratingChange !== null && <span className={row.ratingChange >= 0 ? 'delta' : 'delta is-down'}>{signed(row.ratingChange)}</span>}
      </span>
    </a>
  );
}

function RecentGames({ rows }: { rows: GameRow[] }) {
  if (rows.length === 0) return null;
  return (
    <Section title="Recent games">
      <div className="pcard is-list" data-testid="recent-games">
        {rows.slice(-3).reverse().map((r) => <GameRowLink key={r.game.id} row={r} />)}
        <a className="grow-all" href={href('progress/games')}>All {rows.length} games<span className="chev" aria-hidden>›</span></a>
      </div>
    </Section>
  );
}

export function earlyView(rows: GameRow[]) {
  const last = rows.slice(-20);
  const before = rows.length >= 40 ? rows.slice(-40, -20) : null;
  const now = earlyRate(last);
  const prev = before ? earlyRate(before) : null;
  const waiting = rows.slice(-40).filter((r) => !r.early.measured).length;
  return { last, before, now, prev, waiting };
}

function EarlyCard({ rows, tIdx }: { rows: GameRow[]; tIdx: number | null }) {
  const { last, before, now, prev, waiting } = earlyView(rows);
  const strip = [...(before ? [{ name: '20 before', squares: squaresOf(before), markerAt: markerIn(before, tIdx) }] : []), { name: rows.length > 20 ? 'Last 20' : 'So far', squares: squaresOf(last), markerAt: markerIn(last, tIdx) }];
  return (
    <Card id="early" testid="card-early" title="Early blunders" provisional={now.n < PROVISIONAL_N}
      empty={now.n === 0 ? (waiting ? `${waiting} games waiting to be measured` : 'No rated rapid games measured yet') : undefined}
      value={<><strong data-testid="early-value">{now.k} of {now.n}</strong><span className="pcard-unit">games</span></>}
      sub={<>{rows.length > 20 ? 'Last 20 rated rapid' : `${now.n} rated rapid`}{prev ? ` · ${prev.k} in the 20 before` : ''}{waiting ? ` · ${waiting} waiting` : ''}</>}
      range={now.n ? rangeText(now) : null}>
      <GameSquares rows={strip} marker="Training" title={`Early blunders: ${now.k} of the last ${now.n} rated rapid games${prev ? `, ${prev.k} of the ${prev.n} before` : ''}.`} />
    </Card>
  );
}

export function ratingPoints(rows: GameRow[]) {
  return rows.filter((r) => r.game.playerRating !== null).map((r) => ({ x: r.index, y: r.game.playerRating!, label: `Game ${r.index}, ${shortDate(r.game.endDate)}: ${r.game.playerRating}${r.ratingChange !== null ? ` (${signed(r.ratingChange)})` : ''}` }));
}

function RatingCard({ rows, tIdx }: { rows: GameRow[]; tIdx: number | null }) {
  const live = useLiveRatings();
  const pts = ratingPoints(rows);
  const last = pts[pts.length - 1];
  const current = live?.rapid?.rating ?? last?.y ?? null;
  const twentyAgo = pts.length > 20 ? pts[pts.length - 21]!.y : null;
  const shown = pts.slice(-40);
  return (
    <Card id="rating" testid="card-rating" title="Rapid rating" empty={current === null ? 'No rapid rating yet' : undefined}
      value={<strong data-testid="headline-rating">{current}</strong>}
      sub={<>{twentyAgo !== null && last ? `${signed(last.y - twentyAgo)} over 20 games · ` : ''}{pts.length} rated games</>}>
      {shown.length > 1 && <LineChart points={shown} xMin={shown[0]!.x} xMax={shown[shown.length - 1]!.x} format={(y) => String(Math.round(y))} xLabel="games" vline={tIdx !== null ? { x: tIdx, label: 'Training' } : null} title={`Rapid rating after each of the last ${shown.length} rated rapid games, from ${shown[0]!.y} to ${shown[shown.length - 1]!.y}.`} height={104} />}
    </Card>
  );
}

function MistakesCard({ rows, tIdx }: { rows: GameRow[]; tIdx: number | null }) {
  const done = rows.filter((r) => r.analysed);
  const last = done.slice(-20);
  const r = errorRatio(last);
  const roll = rollingErrors(rows, 20);
  return (
    <Card id="mistakes" testid="card-mistakes" title="Big mistakes" provisional={last.length < PROVISIONAL_N} empty={!r ? 'No analysed rapid games yet' : undefined}
      value={r && <><strong>{per100(r.rate)}</strong><span className="pcard-unit">per 100 moves</span></>}
      sub={r && <>{last.length < 20 ? `${last.length} rated rapid` : 'Last 20 rated rapid'} · {r.events} in {r.decisions} moves</>}
      range={r && r.se !== null ? `95% range ${per100(r.lo)}–${per100(r.hi)}` : null}>
      {roll.length > 1 && <LineChart points={roll.map((p) => ({ x: p.index, y: 100 * p.rate }))} band={roll.map((p) => ({ x: p.index, lo: 100 * p.lo, hi: 100 * p.hi }))} xMin={roll[0]!.index} xMax={roll[roll.length - 1]!.index} yMin={0} format={(y) => y.toFixed(1)} xLabel="games" vline={tIdx !== null ? { x: tIdx, label: 'Training' } : null} title="Big mistakes per 100 moves over each run of 20 rated rapid games, with the 95% range as a band." height={104} />}
    </Card>
  );
}

function LossRateCard({ games }: { games: GameRecord[] }) {
  const lines = lossRateLines(games);
  if (!lines.length) return null;
  return (
    <section className="pcard is-static" data-testid="card-loss-rate">
      <span className="pcard-head"><span className="pcard-title">Material lost to a move</span></span>
      {lines.map(({ tc, recent, before }) => (
        <span key={tc} className="pcard-sub" data-testid={`loss-rate-${tc}`}>
          <strong>{recent.per40!.toFixed(1)}</strong> per 40 moves in your last {recent.games} rated {tc === 'blitz' ? '5-minute' : '10-minute'} games
          {before.per40 !== null && before.games > 0 ? ` (${before.per40.toFixed(1)} in the ${before.games} before)` : ''}
        </span>
      ))}
    </section>
  );
}

/** Lines he keeps going wrong in early: a big error by move 10 in games after the same first two moves each (ADR-087). */
function EarlyErrorsCard({ games }: { games: GameRecord[] }) {
  const lines = earlyErrorLines(games).slice(0, 3);
  if (!lines.length) return null;
  return (
    <section className="pcard is-static" data-testid="card-early-errors">
      <span className="pcard-head"><span className="pcard-title">Big errors by move 10</span></span>
      {lines.map(({ side, prefix, recent, before }) => (
        <span key={`${side}|${prefix.join(',')}`} className="pcard-sub" data-testid="early-errors-line">
          <strong>{recent.early} of your last {recent.games}</strong> games as {side === 'white' ? 'White' : 'Black'} after {movesText(prefix)}
          {before.games > 0 ? ` (${before.early} of ${before.games} before)` : ''}
        </span>
      ))}
    </section>
  );
}

function ChancesCard({ rows }: { rows: GameRow[] }) {
  const list = chanceList(rows.slice(-40));
  const taken = list.filter((c) => c.chance.taken).length;
  const rate = rateOfMarks(list.map((c) => ({ ok: c.chance.taken, ts: 0, uuid: '' })));
  return (
    <Card id="chances" testid="card-chances" title="Chances taken" provisional={list.length < PROVISIONAL_N} empty={list.length === 0 ? 'No clear chances in these games' : undefined}
      value={<><strong>{taken} of {list.length}</strong><span className="pcard-unit">{pctText(rate.rate)}</span></>}
      sub={<>Clear chances · last {Math.min(40, rows.length)} rated rapid</>}
      range={rangeText(rate)}>
      <MarkStrip marks={list.map((c) => ({ ok: c.chance.taken, label: '' }))} title={`${taken} of ${list.length} clear chances taken; filled marks were taken.`} />
    </Card>
  );
}

function HowCard({ rows }: { rows: GameRow[] }) {
  const phases = byPhase(rows.slice(-40));
  const top = phases.filter((p) => p.ratio).sort((a, b) => b.ratio!.rate - a.ratio!.rate)[0];
  return (
    <a className="pcard" href={href('progress/how')} data-testid="card-how">
      <span className="pcard-head"><span className="pcard-title">How you play</span><span className="chev" aria-hidden>›</span></span>
      {top && <span className="pcard-value"><strong className="pcard-mid">Moves {top.label.replace('Moves ', '')}</strong><span className="pcard-unit">most big mistakes</span></span>}
      <BarList max={Math.max(1, ...phases.map((p) => (p.ratio ? 100 * (p.ratio.se !== null ? p.ratio.hi : p.ratio.rate) : 0)))} format={(v) => v.toFixed(1)}
        rows={phases.map((p) => ({ key: p.key, label: p.label, value: p.ratio ? 100 * p.ratio.rate : null, ...(p.ratio && p.ratio.se !== null ? { lo: 100 * p.ratio.lo, hi: 100 * p.ratio.hi } : {}) }))} />
      <span className="pcard-sub">Big mistakes per 100 moves · last {Math.min(40, rows.length)} games · also by type, clock and colour</span>
    </a>
  );
}

export const SENSE_TEXT = {
  'safe-or-not': { id: 'danger', title: 'Spotting danger', there: 'unsafe', not: 'safe', ask: '“Is this move safe?”' },
  'chance-or-not': { id: 'spot-chances', title: 'Spotting chances', there: 'with a chance', not: 'without', ask: '“Anything to win here?”' },
} as const;

function SenseCard({ attempts, kind, withdrawn }: { attempts: Attempt[]; kind: 'safe-or-not' | 'chance-or-not'; withdrawn: Set<string> }) {
  const t = SENSE_TEXT[kind];
  const { spotted, alarms } = senseMarks(attempts, kind, withdrawn);
  const s = rateOfMarks(spotted);
  const f = rateOfMarks(alarms);
  if (s.n + f.n === 0) return null;
  return (
    <Card id={t.id} testid={`card-${t.id}`} title={t.title} provisional={s.n < PROVISIONAL_N || f.n < PROVISIONAL_N}
      value={<><strong>{pctText(s.rate)}</strong><span className="pcard-unit">spotted</span></>}
      sub={<>New positions · {s.n} {t.there}, {f.n} {t.not}</>}>
      <RangeRows rows={[{ label: 'Spotted', rate: s }, { label: 'False alarms', rate: f, bad: true }]} title={`${t.title}: ${s.k} of ${s.n} spotted, ${f.k} false alarms in ${f.n}.`} />
    </Card>
  );
}

export function TrainingChart({ marks, noun, title }: { marks: Mark[]; noun: string; title: string }) {
  if (marks.length >= 40) {
    const b = markBlocks(marks, 20);
    return <BlockChart blocks={b.blocks} pending={b.pending} size={20} noun={noun} title={title} />;
  }
  return <MarkStrip marks={marks.map((m) => ({ ok: m.ok, label: '' }))} title={title} />;
}

function OwnMoveCard({ attempts }: { attempts: Attempt[] }) {
  const { marks, unrated } = ownMoveMarks(attempts);
  const r = rateOfMarks(marks);
  if (r.n === 0 && unrated === 0) return null;
  return (
    <Card id="own-move" testid="card-ownmove" title="Your move" provisional={r.n < PROVISIONAL_N}
      value={<><strong>{pctText(r.rate)}</strong><span className="pcard-unit">sound</span></>}
      sub={<>{r.k} of {r.n} new positions{unrated ? ` · ${unrated} not rated` : ''}</>}
      range={r.n ? rangeText(r) : null}>
      <TrainingChart marks={marks} noun="Positions" title={`Your move: ${r.k} of ${r.n} new positions sound.`} />
    </Card>
  );
}

function PuzzlesCard({ attempts }: { attempts: Attempt[] }) {
  const marks = puzzleMarks(attempts);
  const r = rateOfMarks(marks);
  if (r.n === 0) return null;
  return (
    <Card id="puzzles" testid="card-unseen" title="New puzzles" provisional={r.n < PROVISIONAL_N}
      value={<><strong>{pctText(r.rate)}</strong><span className="pcard-unit">solved</span></>}
      sub={<>{r.k} of {r.n} new puzzles</>}
      range={rangeText(r)}>
      <TrainingChart marks={marks} noun="Puzzles" title={`New puzzles: ${r.k} of ${r.n} solved on the first try.`} />
    </Card>
  );
}

export function cellLegend(cells: ReturnType<typeof conceptCells>) {
  const order = ['passed', 'recheck', 'failed', 'studied', 'started', 'new'] as const;
  return order.filter((s) => cells.some((c) => c.state === s)).map((s) => ({ swatch: `cell-sw is-${s}`, text: `${CELL_TEXT[s]} ${cells.filter((c) => c.state === s).length}` }));
}

function ChecksCard({ learner, now }: { learner: Learner; now: number }) {
  const cells = conceptCells(learner.statuses, now);
  const passed = cells.filter((c) => c.state === 'passed' || c.state === 'recheck').length;
  const checked = learner.statuses.filter((s) => s.lastCheck || s.stage === 'demonstrated').length;
  return (
    <Card id="checks" testid="card-coverage" title="Topics passed"
      value={<><strong>{passed}</strong><span className="pcard-unit">passed</span></>}
      sub={<>{checked} of {cells.length} topics checked · checked again after 21 days</>}>
      <ConceptGrid cells={cells} title={`Topics passed: ${passed} of ${cells.length}.`} />
      <Legend items={cellLegend(cells)} />
    </Card>
  );
}

function ActivityCard({ attempts, now }: { attempts: Attempt[]; now: number }) {
  const days = activityDays(attempts, now, 28);
  const active = days.filter((d) => d.firstLooks + d.other > 0).length;
  const total = days.reduce((t, d) => t + d.firstLooks + d.other, 0);
  const fresh = days.reduce((t, d) => t + d.firstLooks, 0);
  return (
    <Card id="activity" testid="card-activity" title="Practice"
      value={<><strong>{active} of 28</strong><span className="pcard-unit">days</span></>}
      sub={<>{total} positions · {fresh} new</>}>
      <DayBars days={days} title={`Positions answered per day over the last 28 days: ${total} in all, on ${active} days.`} />
      <Legend items={[{ swatch: 'bar-sw-a', text: 'New' }, { swatch: 'bar-sw-b', text: 'Seen before' }]} />
    </Card>
  );
}

function attemptsForSet(learner: Learner, set: string, withdrawn: Set<string>): { title: string; uuids: string[] } {
  if (set === 'unseen') return { title: 'Unseen puzzles', uuids: unseenAccuracy(learner.attempts).attemptUuids };
  if (set === 'retention') return { title: 'Scheduled reviews', uuids: retention(learner.attempts).attemptUuids };
  if (set === 'own-move') return { title: 'Your move: new positions', uuids: ownMoveMarks(learner.attempts).marks.map((m) => m.uuid) };
  if (set === 'sense:safe-or-not' || set === 'sense:chance-or-not') {
    const m = senseMarks(learner.attempts, set.slice(6) as 'safe-or-not' | 'chance-or-not', withdrawn);
    return { title: set.endsWith('safe-or-not') ? 'Is this move safe? New positions' : 'Anything to win? New positions', uuids: [...m.spotted, ...m.alarms].map((x) => x.uuid) };
  }
  if (set.startsWith('concept:')) {
    const c = CONCEPT_BY_ID.get(set.slice(8));
    if (c) return { title: `Unseen puzzles: ${c.title}`, uuids: unseenAccuracy(learner.attempts, { themes: c.themes }).attemptUuids };
  }
  return { title: 'Positions', uuids: [] };
}

const OUTCOME_TEXT: Record<Attempt['outcome'], string> = { success: 'solved first try', fail: 'missed', assisted: 'assisted', skipped: 'skipped' };

export function PositionsList({ route, learner }: { route: Route; learner: Learner }) {
  const set = route.query.get('set') ?? 'unseen';
  const games = useGames();
  const withdrawn = useMemo(() => withdrawnControls(games ?? []), [games]);
  const { title, uuids } = attemptsForSet(learner, set, withdrawn);
  const wanted = new Set(uuids);
  const rows = learner.attempts.filter((a) => wanted.has(a.uuid)).sort((a, b) => b.ts - a.ts);
  return (
    <div className="page" data-testid="positions">
      <a className="back" href={href('progress/all')}>Statistics</a>
      <h1>{title}</h1>
      <p className="muted">{rows.length} attempt{rows.length === 1 ? '' : 's'}, newest first. These are exactly the rows behind the number.</p>
      <ul className="attempt-list">
        {rows.map((a) => (
          <li key={a.uuid}>
            <a href={href(`progress/position/${a.uuid}`)} data-testid="attempt-row" data-outcome={a.outcome}>
              <span className={`outcome-mark is-${a.outcome}`} aria-hidden />
              <span className="concept-name">{OUTCOME_TEXT[a.outcome]}</span>
              <span className="concept-meta">
                {new Date(a.ts).toLocaleDateString()} {a.themes.filter((t) => THEMES[t]).map((t) => THEMES[t]!.name).join(', ')}{a.rating ? `, rated ${a.rating}` : ''}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PositionView({ uuid, learner }: { uuid: string; learner: Learner }) {
  const pool = usePool();
  const [again, setAgain] = useState(false);
  const a = learner.attempts.find((x) => x.uuid === uuid);
  if (!learner.ready || !pool) return <div className="page"><p className="muted">Loading</p></div>;
  if (!a) return <div className="page"><p>Attempt not found.</p><a href={href('progress')}>Progress</a></div>;
  const back = <a className="back" href={href('progress/all')}>Statistics</a>;
  const when = new Date(a.ts).toLocaleString();

  if (a.exerciseKind === 'lesson-try') {
    const [, lessonId, stepNo] = a.exerciseId.split(':');
    const lesson = lessonId ? LESSON_BY_ID.get(lessonId) : undefined;
    return (
      <div className="page">{back}
        <h1>Lesson example</h1>
        <p>{lesson?.title ?? a.exerciseId}, part {stepNo}. {OUTCOME_TEXT[a.outcome]} on {when}.</p>
        {lesson && <a className="button" href={href(`learn/${lesson.conceptId}`)}>Open the concept</a>}
      </div>
    );
  }
  if (a.exerciseKind !== 'puzzle') {
    const what: Record<string, string> = { opening: 'Repertoire move', endgame: 'King and pawn ending', 'own-game': 'Position from your own game', sense: 'Question from your own game', 'own-move': 'Your own move in a position from your game', playout: 'Play-out from your own game', 'opening-run': 'Opening from move 1' };
    return (
      <div className="page" data-testid="attempt-other">{back}
        <h1>{what[a.exerciseKind] ?? 'Exercise'}</h1>
        <p>{OUTCOME_TEXT[a.outcome]} on {when}.</p>
      </div>
    );
  }
  const puzzle = pool.byId.get(a.exerciseId.replace(/^lichess:/, ''));
  if (!puzzle) return <div className="page">{back}<h1>Position retired</h1><p>This attempt ({OUTCOME_TEXT[a.outcome]}, {when}) is kept, but its position is no longer in the installed pack.</p></div>;
  if (again) {
    return (
      <div className="page run">{back}
        <PuzzlePlayer puzzle={puzzle} context="practice" conceptId={a.conceptId} sessionId={null} packVersion={pool.version} allowHints heading="Repeat (not counted as unseen)" onNext={() => setAgain(false)} nextLabel="Done" />
      </div>
    );
  }
  const run = startRun(puzzle);
  let pos = positionFromFen(run.fen);
  const firstSan = a.firstMove ? safeSan(run.fen, a.firstMove) : null;
  const line: string[] = [];
  for (const u of run.line.slice(1)) {
    line.push(sanOf(pos, u));
    pos = applyUci(pos, u);
  }
  return (
    <div className="page" data-testid="position-view">{back}
      <p className="kicker">{when}</p>
      <h1>{run.solver === 'white' ? 'White' : 'Black'} to move</h1>
      <Board fen={run.fen} orientation={run.solver} movable={null} lastMove={run.setupMove} />
      <dl className="facts">
        <dt>Result</dt><dd>{OUTCOME_TEXT[a.outcome]}{a.fresh ? ', first time seen' : a.scheduledReview ? ', scheduled review' : ', repeat'}</dd>
        <dt>Your first move</dt><dd>{firstSan ?? 'none'}</dd>
        <dt>Solution</dt><dd>{line.join(' ')}</dd>
        <dt>Themes</dt><dd>{puzzle.themes.filter((t) => THEMES[t]).map((t) => THEMES[t]!.name).join(', ') || 'none tagged'}; Lichess rating {puzzle.rating}</dd>
        <dt>Time</dt><dd>{Math.round(a.elapsedMs / 1000)} s{a.hints ? `, ${a.hints} hint` : ''}</dd>
        <dt>Source</dt><dd><a href={`https://lichess.org/training/${puzzle.id}`} target="_blank" rel="noreferrer">Lichess puzzle {puzzle.id}</a>, from <a href={`https://lichess.org/${puzzle.game}`} target="_blank" rel="noreferrer">this game</a></dd>
      </dl>
      <div className="actions"><button className="primary" onClick={() => setAgain(true)}>Practise this again</button></div>
    </div>
  );
}

function safeSan(fen: string, uci: string): string {
  try {
    return sanOf(positionFromFen(fen), uci);
  } catch {
    return uci;
  }
}
