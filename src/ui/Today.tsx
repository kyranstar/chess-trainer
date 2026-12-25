import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { go, href } from '../app/router';
import { useAccount } from '../account/context';
import { greeting } from '../account/greeting';
import { KeepProgress, NextStep } from '../account/KeepProgress';
import { currentRole, isAdminLike } from '../account/role';
import { bumpTally, sessionFinished } from '../account/usage';
import { defaultLength, LENGTH_KEY } from '../app/firstDay';
import { ShareButton } from './Share';
import { climbBest } from '../puzzles/climb';
import { ShareDay } from './ShareDay';
import { shareOfDay } from '../share/day';
import { daysInARow, HomeTiles, StreakRow, Tick, useTrainedDays, WeekRow } from './Home';
import { dayLine } from '../schedule/dayLine';
import { DAY_POSITIONS, streakOf } from '../progress/streak';
import { levelBefore, measures } from '../metrics/metrics';
import { learnedCount } from '../learn/labels';
import { gameComeback } from '../learn/comeback';
import { courseSize } from '../content';
import { type Learner, useDb, useDueReviews, useFocusMode, useJournal, useAppCached, useNow, useOnline, usePack, usePool, useRecentSessions, useTodaySession } from '../app/store';
import { CONCEPT_BY_ID } from '../content';
import type { Concept } from '../content/types';
import { getMeta, newUuid, saveSession, setMeta, updateSession } from '../db/db';
import type { Attempt, BlockKind, GameJournalEntry, ReviewState, SessionBlock, SessionRecord } from '../db/types';
import { CHECK, checkForSession, type ConceptStatus, KPK_CHECK, nextToLearn } from '../learn/curriculum';
import { baselineProgress, DIAGNOSTIC, nextBaselineConcept } from '../learn/diagnostic';
import { activeBlockIndex, addAttempt, carryFrom, completeBlock, countPosition, endEarly, isComeback, isRulesFirst, LEFT_FOR_LATER, localDate, pickTestConcept, planPlaySession, positionWeight, planSession, SESSION_LENGTHS, spend, suggestSessionKind } from '../schedule/session';
import { ConceptStudy } from './Learn';
import { OwnGameDrill, useGames } from './Games';
import { PlayBlock, ReflectBlock } from './PlayDay';
import { SenseDrill, senseItemsFrom } from './Sense';
import { pickSense, type SenseItem } from '../games/sense';
import { ladderAim, levelAim, stretchAim, warmupAim } from '../puzzles/ladder';
import { CheckRunner, conceptPicker, PuzzleStream, ReviewRunner, topicPicker } from './runners';
import { afterTurn, nextTurn, type Turn, WARMUP, warmupLength } from '../schedule/turns';
import { topicDrills, topicTurn } from '../schedule/topicPractice';
import { useArmed, useScreenChange } from '../app/tapGuard';
import { type MoveItem, moveItems } from '../games/ownmove';
import { clockFor, runOpen } from '../schedule/pace';
import { OwnMoveDrill } from './OwnMove';
import { Takeaways } from './Takeaways';
import { KeepLast, RunDots, RunFrame, shortDate } from './Stage';
import { rapidRows, ratingSinceStart, trainingStartOf } from '../progress/series';
import { dayReview } from '../schedule/review';
import { movesToAsk, positionOf, seenPositions } from '../schedule/position';
import { type DrillPosition, drillPositions } from '../games/metrics';
import { type PlayoutPick, playoutForDay } from '../games/playout';
import { PlayoutDrill } from './Playout';
import { type OrunPick, openingRunForDay } from '../openings/run';
import { OpeningRun } from './OpeningRun';
import { useOpeningBook, useOpeningPrefs, useStoredRepertoire } from './Openings';
import { Arrival, RouteChoice, useRoute, useWorld, WorldHead } from '../world/WorldHome';
import { routeShift } from '../world/season';
import { MaiaTurn, type MaiaPick, useMaiaCurves } from './MaiaPuzzle';
import { kindOfTurn, maiaRating, pickMaia } from '../puzzles/maia';

/** A small stable hash for choosing among a few candidates by turn. */
function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h ^ (h >>> 15)) >>> 0;
}

const BLOCK_NAME: Record<BlockKind, string> = { review: 'Warm-up', learn: 'Learn', apply: 'Practice', test: 'Test', play: 'Play', reflect: 'Reflect' };
const mins = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** Positions answered today, in a session or out of one: what makes a day count without a finished session (see ../progress/streak.ts). */
function answeredToday(attempts: Attempt[], now: number): number {
  const today = localDate(now);
  // A run counts what it is worth in positions (ADR-093), as in ../progress/streak.ts.
  return attempts.reduce((n, a) => (a.outcome !== 'skipped' && localDate(a.ts) === today ? n + positionWeight(a) : n), 0);
}

/** Whether the day counts yet, as one plain line (ADR-070). */
function countsLine(n: number): string {
  const need = DAY_POSITIONS - n;
  return need <= 0 ? 'The day counts already.' : `${need} more position${need === 1 ? '' : 's'} and the day counts.`;
}

/** Hides the tab bar while it is on screen, as a board does: the card between two parts is part of the run. */
function Focus() {
  useFocusMode();
  return null;
}

const PART: Record<BlockKind, string> = { review: 'the warm-up', learn: 'the lesson', apply: 'the practice', test: 'the test', play: 'the game', reflect: 'the notes' };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** `ownGames`: whether the device holds games of the learner's own to ask about; without them the plan does not name any (ADR-066). */
function blockSubject(b: SessionBlock, ownGames: boolean): string {
  const c = b.conceptId ? CONCEPT_BY_ID.get(b.conceptId) : null;
  if (b.kind === 'review') return b.reviews !== undefined ? 'Two easy positions, then one you missed' : 'Positions you missed before';
  if (b.carry) return `Yesterday’s last ${b.positions}`;
  if (b.kind === 'learn') return c ? c.title : 'No new lesson today';
  if (b.kind === 'apply') return ownGames ? (c ? `${c.title}, and your own games` : 'Your own games') : (c ? c.title : 'New positions');
  if (b.kind === 'play') return 'One rapid game';
  if (b.kind === 'reflect') return 'Result and turning point';
  return 'Mixed unseen positions';
}

/** The day's blocks. `why` adds the reason for each: shown with the plan before starting, not while it runs. */
function Scoresheet({ session, activeIndex, why = false, ownGames = true }: { session: SessionRecord; activeIndex: number; why?: boolean; ownGames?: boolean }) {
  return (
    <ol className="scoresheet" data-testid="scoresheet">
      {session.blocks.map((b, i) => (
        <li key={`${b.kind}-${i}`} className={`sheet-row is-${b.status}${i === activeIndex ? ' is-current' : ''}`} data-testid={`block-${b.carry ? 'carry' : b.kind}`} data-status={b.status}>
          <span className="sheet-no">{i + 1}</span>
          <div className="sheet-main">
            <p className="sheet-title">
              {BLOCK_NAME[b.kind]} <span className="sheet-subject">{blockSubject(b, ownGames)}</span>
            </p>
            {why && b.reason && <p className="sheet-why">{b.reason}</p>}
            {b.notice && <p className="sheet-notice" data-testid={`notice-${b.kind}`}>{b.notice}</p>}
          </div>
          <span className="sheet-time">
            {b.status === 'skipped' ? (b.kind === 'review' && b.budgetSec === 0 ? 'nothing due' : isRulesFirst(b.reason) ? 'after the rules' : b.reason === LEFT_FOR_LATER ? 'another day' : 'skipped') : b.status === 'done' ? `${Math.max(1, Math.round(b.spentSec / 60))} min` : b.positions ? positionsText(b.positions) : `${Math.round(b.budgetSec / 60)} min`}
          </span>
        </li>
      ))}
    </ol>
  );
}

const RESULT_TEXT = { win: 'won', draw: 'drew', loss: 'lost' } as const;
/** A part that ends on a count (ADR-085) is planned in positions, not minutes. */
const positionsText = (n: number) => `${n} position${n === 1 ? '' : 's'}`;

function PlaySummary({ session, entry }: { session: SessionRecord; entry: GameJournalEntry | undefined }) {
  const total = session.blocks.reduce((t, b) => t + b.spentSec, 0);
  return (
    <section className="summary" data-testid="summary">
      <h2>Play day finished</h2>
      <dl className="facts">
        <dt>Time</dt>
        <dd>{Math.round(total / 60)} minutes</dd>
        <dt>Game</dt>
        <dd data-testid="summary-game">{entry ? `${entry.timeControl} ${entry.timeClass}${entry.result ? `, ${RESULT_TEXT[entry.result]}` : ''}${entry.color ? ` as ${entry.color}` : ''}` : 'Not logged'}</dd>
        {entry?.turningPoint && (<><dt>Turning point</dt><dd>{entry.turningPoint}</dd></>)}
        {entry?.nextTime && (<><dt>Next time</dt><dd>{entry.nextTime}</dd></>)}
      </dl>
      <div className="actions"><a className="button primary" href={href('progress')}>See progress</a></div>
    </section>
  );
}

/**
 * The day's training is done (ADR-069). It was a table of eight rows headed "Session finished:
 * 10 of 10 minutes"; the owner did not read it. Now: that it is done, what it did to the three
 * things a person follows (the run of days, the level, the course), this week, and one line for
 * each thing learned or coming back. How the answers went is under "How the N answers went"
 * as takeaways (./Takeaways.tsx), and the list of the day's parts is not shown once the day is done.
 */
function Summary({ session, learner, trained, now }: { session: SessionRecord; learner: Learner; trained: Set<string> | undefined; now: number }) {
  const ids = new Set(session.blocks.flatMap((b) => b.attemptUuids));
  const mine = learner.attempts.filter((a) => ids.has(a.uuid) || a.sessionId === session.id);
  const answered = mine.filter((a) => a.outcome !== 'skipped');
  const learn = session.blocks.find((b) => b.kind === 'learn');
  const concept = learn?.conceptId ? learner.statuses.find((s) => s.concept.id === learn.conceptId) : null;
  const checks = learner.events.filter((e) => (e.type === 'check-passed' || e.type === 'check-failed') && e.ts >= session.createdAt);
  const missed = mine.filter((a) => a.exerciseKind === 'puzzle' && a.outcome !== 'success' && a.outcome !== 'skipped').length;
  const total = session.blocks.reduce((t, b) => t + b.spentSec, 0);
  const minutes = Math.max(1, Math.round(total / 60));
  const run = trained ? streakOf(trained, now).current : 0;
  const gained = learner.level.n > 0 ? learner.level.level - levelBefore(learner.attempts, learner.levelStart, session.createdAt) : 0;
  // Named answers (asked with the topic's name, ADR-083) never move the level.
  const levelMoved = mine.some((a) => measures(a) && a.fresh && a.rating !== null && (a.outcome === 'success' || a.outcome === 'fail'));
  // The topic's practice after its lesson: how many of its own positions were solved, and the hardest.
  const named = (kind: 'puzzle' | 'own-game') => mine.filter((a) => a.named && a.exerciseKind === kind && a.conceptId === concept?.concept.id && a.outcome !== 'skipped');
  const onOwn = named('puzzle');
  const onOwnSolved = onOwn.filter((a) => a.outcome === 'success');
  const upTo = onOwnSolved.reduce((r, a) => Math.max(r, a.rating ?? 0), 0);
  const fromGames = named('own-game');
  const readToday = !!concept && ((concept.stage === 'taught' && !concept.again) || (!!learn?.comeback && (concept.lastTaughtAt ?? 0) >= session.createdAt));
  const passedNow = checks.filter((c) => c.type === 'check-passed').length;
  const learned = learnedCount(learner.statuses);
  const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
  // Closed with "Enough for today": what was not reached, said as what comes first next time (ADR-070).
  const left = session.endedEarly ? session.blocks.filter((b) => b.status === 'skipped' && b.reason === LEFT_FOR_LATER && (b.kind === 'learn' || b.kind === 'test') && b.conceptId) : [];
  // His rapid rating since training began, where the day ends (ADR-085): what the training is for.
  const games = useGames();
  const rating = useMemo(() => (games ? ratingSinceStart(rapidRows(games), trainingStartOf(learner.attempts)) : null), [games, learner.attempts]);
  const climbTop = useMemo(() => climbBest(learner.attempts)?.top ?? null, [learner.attempts]);
  return (
    <>
      <section className="done-card" data-testid="summary">
        <span className="done-check" aria-hidden="true"><Tick size={30} /></span>
        <div className="done-title">
          <h2>Done for today</h2>
          <p className="muted" data-testid="summary-time">{minutes} minute{minutes === 1 ? '' : 's'}{answered.length ? `, ${answered.length} position${answered.length === 1 ? '' : 's'}` : ''}</p>
        </div>
        <div className="done-stats">
          {run > 0 && <div className="done-stat is-streak" data-testid="done-streak"><strong>{run}</strong><span>{daysInARow(run).replace(/^\d+ /, '')}</span></div>}
          {/* A level that went up is said as what was gained; one that did not is said as where it stands. */}
          {levelMoved && <div className="done-stat is-level" data-testid="done-level"><strong>{gained > 0 ? signed(gained) : learner.level.level}</strong><span>{gained > 0 ? `level, now ${learner.level.level}` : 'puzzle level'}</span></div>}
          <div className="done-stat is-course" data-testid="done-course"><strong>{passedNow > 0 ? signed(passedNow) : learned}</strong><span>{passedNow > 0 ? `topic${passedNow === 1 ? '' : 's'}, now ${learned}` : `of ${courseSize(isAdminLike())} topics`}</span></div>
        </div>
        {rating && (
          <p className="done-rating" data-testid="done-rating">
            Rapid rating <strong>{rating.to}</strong>, {rating.change === 0 ? 'the same as' : `${signed(rating.change)} since`} you started training
            <span className="done-rating-from"> ({rating.from} on {shortDate(rating.fromDate)})</span>
          </p>
        )}
        {trained && <WeekRow days={trained} now={now} big />}
      </section>
      <ul className="done-rows" data-testid="done-rows">
        {checks.map((c) => (
          <li key={c.uuid} className={c.type === 'check-passed' ? 'is-good' : 'is-back'}>
            <span className="done-mark" aria-hidden="true">{c.type === 'check-passed' ? <Tick size={15} /> : '↺'}</span>
            <p><strong>{CONCEPT_BY_ID.get(c.conceptId)?.title}</strong> {c.type === 'check-passed' ? 'learned: test passed' : 'test missed'}</p>
          </li>
        ))}
        {concept && readToday && (
          <li className="is-read" data-testid="done-read"><span className="done-mark" aria-hidden="true"><Tick size={15} /></span><p><strong>{concept.concept.title}</strong> read{onOwn.length > 0 && ` · ${onOwnSolved.length} of ${onOwn.length} on your own${upTo > 0 ? `, up to ${upTo}` : ''}`}</p></li>
        )}
        {concept && fromGames.length > 0 && (
          <li className="is-read" data-testid="done-games"><span className="done-mark" aria-hidden="true">♞</span><p><strong>{fromGames.filter((a) => a.outcome === 'success').length} of {fromGames.length}</strong> from your games</p></li>
        )}
        {left.map((b) => (
          <li key={b.kind} className="is-read" data-testid="done-left"><span className="done-mark" aria-hidden="true">→</span><p><strong>{CONCEPT_BY_ID.get(b.conceptId!)?.title}</strong> {b.kind === 'learn' ? 'lesson not read' : 'test not taken'}</p></li>
        ))}
        {missed > 0 && <li className="is-back"><span className="done-mark" aria-hidden="true">↺</span><p><strong>{missed} position{missed === 1 ? '' : 's'}</strong> missed</p></li>}
      </ul>
      <div className="actions">
        {/* The day itself, to send (ADR-089), and the one filled button (ADR-105); the plain link to the app stays on the account page. */}
        {(() => { const day = shareOfDay(learner.attempts, session, ids, now); return <ShareDay attempts={day.attempts} date={day.date} streak={run} />; })()}
        <div className="done-more">
          {/* A personal best to go after once the day is done (ADR-091). */}
          <a className="button" data-testid="summary-climb" href={href('practice/run', { mode: 'climb' })}>Climb{climbTop !== null ? ` · best ${climbTop}` : ''}</a>
          <a className="button" data-testid="summary-mix" href={href('practice/run', { mode: 'mix' })}>Keep practising</a>
        </div>
      </div>
      {/* What to take from the day (it was a table of eight rows): see ./Takeaways.tsx. */}
      <details className="done-details" data-testid="summary-details">
        <summary>{answered.length > 1 ? `How the ${answered.length} answers went` : 'How it went'}</summary>
        <Takeaways attempts={mine} />
        <p><a href={href('progress')}>See progress</a></p>
      </details>
      <KeepProgress where="summary" />
      {answered.length === 0 && <p className="summary-share"><ShareButton quiet /></p>}
    </>
  );
}

/** The way to the Account page, in the corner of Today (ADR-063): the account's initial, or for a guest the words "Sign in" (ADR-068). */
function AccountLink({ name, guest }: { name: string; guest: boolean }) {
  return (
    // A guest's corner says what there is to do there (ADR-068): a figure with no word was not read as "sign in".
    <a className={`account-link${guest ? ' is-guest' : ''}`} data-testid="account-link" href={href('account')} aria-label={guest ? undefined : 'Account'}>
      {guest ? 'Sign in' : (name.trim()[0] ?? '?').toUpperCase()}
    </a>
  );
}


export function Today({ learner }: { learner: Learner }) {
  const db = useDb();
  const account = useAccount();
  const online = useOnline();
  const pack = usePack();
  const appCached = useAppCached();
  const now = useNow();
  const session = useTodaySession();
  const due = useDueReviews(learner.reviews, now);
  // The length offered: what was chosen on this device, else ten minutes for a new person, else thirty (ADR-066).
  const chosen = useLiveQuery(async () => (await getMeta<number>(db, LENGTH_KEY)) ?? null, [db]);
  const finished = useLiveQuery(() => db.sessions.filter((s) => s.status === 'done').count(), [db]);
  const length = defaultLength({ finishedSessions: finished ?? 0, role: currentRole(), chosen: chosen ?? undefined });
  const setLength = (m: number) => void setMeta(db, LENGTH_KEY, m);
  const history = useRecentSessions();
  const journal = useJournal();
  const myGames = useGames();
  // Rapid games only: that is the kind of game the play day is for.
  const playedDates = useMemo(() => (myGames ?? []).filter((g) => g.timeClass === 'rapid').map((g) => g.endDate), [myGames]);
  const username = useLiveQuery(async () => (await getMeta<string>(db, 'chesscom.username')) ?? '', [db]);
  // A play day is a game on Chess.com that the app then fetches: offered only to someone who
  // plays there (ADR-066; every visitor was being told on the third day that it was a play day).
  const plays = currentRole() !== 'member' || !!username;
  const suggested = useMemo(() => suggestSessionKind(history, now, playedDates), [history, now, playedDates]);
  const suggestion = plays ? suggested : { kind: 'study' as const, reason: '' };
  const starting = useRef(false);
  const baseline = useMemo(() => baselineProgress(learner.statuses), [learner.statuses]);
  // Own games are promised only when the device holds some that have been looked at.
  const ownGames = (myGames ?? []).some((g) => g.analysis !== null);

  // A learned topic his games bring back (ADR-083 §6a), with the line that says why.
  const comeback = useMemo(() => gameComeback({ games: myGames ?? [], statuses: learner.statuses, sessions: history, now }), [myGames, learner.statuses, history, now]);
  // The practice an earlier day stopped partway through: its last positions come first (ADR-085).
  const carry = useMemo(() => carryFrom(history, localDate(now)), [history, now]);
  const preview = useMemo(
    () => planSession({ id: 'preview', now, budgetMin: length, statuses: learner.statuses, dueCount: due.length, online, ownGames, newToChess: learner.newToChess, comeback, carry }),
    [now, length, learner.statuses, due.length, online, ownGames, comeback, carry],
  );

  const trained = useTrainedDays(learner);
  // Where the pawn is on the river (ADR-106), and the crossing chosen for today.
  const world = useWorld(learner, myGames, now);
  const [route, setRoute] = useRoute();
  // The day as the home screen says it: a play day is the game; otherwise the plan's own topic and parts.
  const day = useMemo(
    () => (suggestion.kind === 'play' ? dayLine(planPlaySession({ id: 'preview-play', now, dueCount: due.length })) : dayLine(preview)),
    [suggestion.kind, preview, now, due.length],
  );

  if (session === undefined || !learner.ready || chosen === undefined || finished === undefined || username === undefined || route === undefined) return <div className="page"><p className="muted">Loading</p></div>;

  async function start(kind: 'study' | 'play') {
    if (starting.current) return; // a second tap must not plan a second session
    starting.current = true;
    const s = kind === 'play'
      ? planPlaySession({ id: newUuid(), now: Date.now(), dueCount: due.length })
      : { ...planSession({ id: newUuid(), now: Date.now(), budgetMin: length, statuses: learner.statuses, dueCount: due.length, online, ownGames, newToChess: learner.newToChess, comeback, carry }), route };
    try {
      await saveSession(db, s);
      bumpTally('started');
      go('today/run');
    } finally {
      starting.current = false;
    }
  }

  const packReady = pack?.state === 'installed';
  const dateLabel = new Date(now).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  if (!session) {
    return (
      <div className="page home is-world" data-testid="today" data-state="unplanned">
        <WorldHead world={world}>
          <div className="page-head home-head">
            <div>
              <p className="kicker">{dateLabel}</p>
              {account ? <h1 data-testid="greeting">{greeting(new Date(now), account.name)}</h1> : <h1>Today</h1>}
            </div>
            {account && <AccountLink name={account.name} guest={account.guest} />}
          </div>
        </WorldHead>
        {trained && <StreakRow days={trained} now={now} />}
        {/* The one filled block on the screen is the one thing to do (ADR-069): the day in a title
            and a sentence, its parts as a strip, and the button. The plan with its reasons is one
            tap away. On a play day the block is the game, and training is the link under it. */}
        <section className="hero" data-testid="today-card" data-kind={suggestion.kind}>
          <div className="hero-head">
            <p className="hero-kicker">{suggestion.kind === 'play' ? 'Today is a play day' : 'Today’s training'}</p>
            <span data-testid="today-length">{suggestion.kind === 'play' ? '' : `${length} min`}</span>
          </div>
          <h2>{day.title}</h2>
          {day.line && <p className="hero-line" data-testid="today-line">{day.line}</p>}
          {suggestion.kind === 'study' && (
            <div className="hero-parts" role="img" aria-label={day.parts.map((p) => `${p.label} ${p.minutes} min`).join(', ')}>
              {day.parts.map((p) => <span key={p.kind} style={{ flex: `${p.minutes} 1 0` }}><i />{p.label}</span>)}
            </div>
          )}
          {/* The day's crossing (ADR-106): the same parts either way; the bridge aims the practice higher. */}
          {suggestion.kind === 'study' && <RouteChoice value={route} onChange={setRoute} />}
          {suggestion.kind === 'play'
            ? <button className="hero-go" data-testid="start-play" onClick={() => void start('play')}>Play a game</button>
            : <button className="hero-go" data-testid="start-session" disabled={!packReady} onClick={() => void start('study')}>Start training</button>}
          <details className="hero-plan" data-testid="plan">
            <summary>{suggestion.kind === 'play' ? 'The training instead' : 'What is in it'}</summary>
            <Scoresheet session={preview} activeIndex={-1} why ownGames={ownGames} />
          </details>
        </section>
        <HomeTiles learner={learner} games={myGames} now={now} course={false} />
        <div className="home-links">
          <a data-testid="start-mix" href={href('practice/run', { mode: 'mix' })}>Just practise</a>
          {suggestion.kind === 'play'
            ? <button className="link" data-testid="start-session" disabled={!packReady} onClick={() => void start('study')}>Start training</button>
            : plays && <button className="link" data-testid="start-play" onClick={() => void start('play')}>Play a game</button>}
        </div>
        <p className="muted small" data-testid="suggestion" data-kind={suggestion.kind} hidden={suggestion.kind === 'study'}>{suggestion.reason}</p>
        {/* The one next step for someone who has not set the app up: sign in, the Home Screen, then Chess.com (ADR-068). */}
        {username !== undefined && <NextStep chesscom={username !== ''} newToChess={learner.newToChess} />}
        {!packReady && (online
          ? <p className="muted small" data-testid="pack-missing">Getting the practice positions ready…</p>
          : <p className="note" data-testid="pack-missing">The practice positions are not on this device yet. Connect once to download them.</p>)}
        {/* Said only when it needs attention: once the app is stored for offline use there is nothing to say. */}
        {packReady && appCached === true
          ? <p className="offline-ok" data-testid="offline-ready" data-ready="true">Ready offline</p>
          : (
            <p className="note" data-testid="offline-ready" data-ready="false">
              {appCached === false
                ? 'This browser cannot keep the app for use without a connection.'
                : online
                  ? 'Still saving the app for use without a connection. Keep it open a moment.'
                  : 'The app is not fully saved on this device yet; it needs a connection once.'}
            </p>
          )}
        {/* One thing to do on this screen: start. The length, the plan and the optional
            baseline are a tap away for the day they are wanted. */}
        <details className="today-options" data-testid="today-options">
          <summary>Session length</summary>
          <div className="length-picker" role="group" aria-label="Session length">
            {SESSION_LENGTHS.map((m) => (
              <button key={m} className={m === length ? 'chip is-on' : 'chip'} aria-pressed={m === length} onClick={() => setLength(m)}>{m} min</button>
            ))}
          </div>
          {!baseline.complete && packReady && (
            <div className="return-card" data-testid="baseline-card">
              <p><strong>Skip what you know.</strong> {baseline.sampled} of {baseline.total} early topics sampled. Optional: about {baseline.positionsLeft} new positions, no hints.</p>
              <div className="actions"><a className="button" data-testid="start-baseline" href={href('today/baseline')}>{baseline.sampled === 0 && learner.attempts.length === 0 ? 'Skip what you know (optional)' : 'Continue where you stopped'}</a></div>
            </div>
          )}
        </details>
      </div>
    );
  }

  const idx = activeBlockIndex(session);
  const head = (
    <div className="page-head home-head">
      <div>
        <p className="kicker">{dateLabel}</p>
        {account ? <h1 data-testid="greeting">{greeting(new Date(now), account.name)}</h1> : <h1>Today</h1>}
      </div>
      {account && <AccountLink name={account.name} guest={account.guest} />}
    </div>
  );
  if (session.status === 'done') {
    // Evening at the stop; its lantern lights if a test was passed in today's session.
    const lit = learner.events.some((e) => e.type === 'check-passed' && e.ts >= session.createdAt);
    return (
      <div className="page home is-world" data-testid="today" data-state="done">
        <Arrival world={world} lit={lit} />
        {head}
        {session.kind === 'play' ? <PlaySummary session={session} entry={journal.find((j) => j.sessionId === session.id)} /> : <Summary session={session} learner={learner} trained={trained} now={now} />}
      </div>
    );
  }
  // A day begun and left (ADR-070; it was a button and the list of parts): the same filled block
  // as before starting, saying what is done and what is left, with "Continue". A day can be
  // closed from here too, and the line beside it says whether it counts yet.
  const open = dayLine(session);
  const begun = session.blocks.some((b) => b.spentSec > 0 || b.status === 'done');
  const leftMin = Math.max(1, Math.round(session.blocks.filter((b) => b.status === 'pending' || b.status === 'active').reduce((t, b) => t + Math.max(0, b.budgetSec - b.spentSec), 0) / 60));
  const doneParts = session.blocks.filter((b) => b.status === 'done').map((b) => PART[b.kind]);
  const answeredNow = answeredToday(learner.attempts, now);
  const study = (session.kind ?? 'study') === 'study';
  const todayIds = new Set(session.blocks.flatMap((b) => b.attemptUuids));
  const shared = shareOfDay(learner.attempts, session, todayIds, now);
  return (
    <div className="page home is-world" data-testid="today" data-state={session.status}>
      <WorldHead world={world}>{head}</WorldHead>
      {trained && <StreakRow days={trained} now={now} />}
      <section className="hero" data-testid="today-card" data-kind={session.kind ?? 'study'}>
        <div className="hero-head">
          <p className="hero-kicker">{study ? 'Today’s training' : 'Today is a play day'}</p>
          <span data-testid="today-left">{study ? `${leftMin} min left` : ''}</span>
        </div>
        <h2>{open.title}</h2>
        {!begun && open.line && <p className="hero-line" data-testid="today-line">{open.line}</p>}
        {study && (
          <div className="hero-parts" role="img" aria-label={open.parts.map((p) => `${p.label}${p.done ? ', done' : ` ${p.minutes} min`}`).join('; ')}>
            {open.parts.map((p) => <span key={p.kind} className={p.done ? 'is-done' : undefined} style={{ flex: `${p.minutes} 1 0` }}><i />{p.label}</span>)}
          </div>
        )}
        <a className="hero-go" data-testid="resume-session" href={href('today/run')}>{begun ? 'Continue' : 'Begin'}</a>
        <details className="hero-plan" data-testid="plan">
          <summary>What is in it</summary>
          <Scoresheet session={session} activeIndex={idx} ownGames={ownGames} />
        </details>
      </section>
      {study && begun && (
        <div className="today-counts" data-testid="today-counts" data-counts={answeredNow >= DAY_POSITIONS}>
          <span className={`done-mark${answeredNow >= DAY_POSITIONS ? ' is-on' : ''}`} aria-hidden="true">{answeredNow >= DAY_POSITIONS ? <Tick size={15} /> : answeredNow}</span>
          <p>{answeredNow >= DAY_POSITIONS ? <><strong>Today counts</strong> {answeredNow} positions so far</> : <><strong>{answeredNow} of {DAY_POSITIONS} positions</strong> for the day to count</>}</p>
          {/* Once the day counts it has something to show (ADR-105): the answers so far, as the done card shares them. */}
          {answeredNow >= DAY_POSITIONS && <ShareDay attempts={shared.attempts} date={shared.date} streak={trained ? streakOf(trained, now).current : 0} look="row" />}
          {/* Offered once something was done: a day with nothing in it is not closed from here. */}
          {(answeredNow > 0 || doneParts.length > 0) && <button className="link" data-testid="enough-today" onClick={() => void updateSession(db, session.id, (x) => endEarly(x, Date.now()))}>Enough for today</button>}
        </div>
      )}
      <HomeTiles learner={learner} games={myGames} now={now} course={false} />
    </div>
  );
}

/** Counts seconds while the page is visible and saves them to the session every few seconds. */
function useBlockClock(session: SessionRecord | null, index: number, running: boolean) {
  const db = useDb();
  const id = session?.id ?? '';
  const [spent, setSpent] = useState(session?.blocks[index]?.spentSec ?? 0);
  const pending = useRef(0);
  useEffect(() => {
    setSpent(session?.blocks[index]?.spentSec ?? 0);
    pending.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, index]);
  useEffect(() => {
    if (!running || !id) return;
    const flush = () => {
      if (pending.current === 0) return;
      const add = pending.current;
      pending.current = 0;
      void updateSession(db, id, (s) => spend(s, index, add, Date.now()));
    };
    const t = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      pending.current += 1;
      setSpent((s) => s + 1);
      if (pending.current >= 5) flush();
    }, 1000);
    return () => {
      clearInterval(t);
      flush();
    };
  }, [db, id, index, running]);
  return spent;
}

/** A "Your move" position for a turn of the practice part, with its clock (see clockFor). */
type MovePick = { item: MoveItem; pace: number; bank: { index: number; of: number; total: number } | null };
/** What each kind of turn carries on this screen (see src/schedule/turns.ts). */
type DayPicks = { playout: PlayoutPick; opening: OrunPick; drill: DrillPosition; move: MovePick; sense: SenseItem; review: ReviewState; maia: MaiaPick };
type DayTurn = Turn<DayPicks>;

export function SessionRun({ learner }: { learner: Learner }) {
  const db = useDb();
  const session = useTodaySession();
  const pool = usePool();
  const now = useNow();
  const dueNow = useDueReviews(learner.reviews, now);
  const idx = session ? activeBlockIndex(session) : -1;
  const block = session && idx >= 0 ? session.blocks[idx]! : null;
  // The part whose card is on screen: its clock does not run while the card is read.
  const pausedAt = useRef<number | null>(null);
  const spent = useBlockClock(session ?? null, Math.max(idx, 0), !!block && pausedAt.current !== idx);
  const [testPhase, setTestPhase] = useState<'check' | 'mixed'>('check');
  // A topic's test is named and begun by the person (ADR-067); it used to start by itself, unnamed.
  const [testBegun, setTestBegun] = useState(false);
  // The session's last position is one above the level, and says so (ADR-067).
  const [stretch, setStretch] = useState(false);
  const runWorth = useRef<number | null>(null);
  const lastTestConcept = useRef<string | null>(null);
  const checkConcept = useRef<Concept | null>(null);
  const checkDecidedFor = useRef<string | null>(null);
  useScreenChange(`${session?.id ?? ''}|${idx}`);
  const armed = useArmed();
  // Set while a block is being closed because its time is up: nothing new is put on screen in between.
  const [leavingIdx, setLeavingIdx] = useState<number | null>(null);
  const games = useGames();
  const openingBook = useOpeningBook();
  const repertoire = useStoredRepertoire();
  const openingPrefs = useOpeningPrefs();
  // Maia's curves for the pack and his rating as they read his first answers (ADR-113).
  const maiaCurves = useMaiaCurves();
  const maiaAt = useMemo(() => (maiaCurves ? maiaRating(maiaCurves, learner.attempts).rating : null), [maiaCurves, learner.attempts]);
  const [testIndex, setTestIndex] = useState(0);
  const senseShown = useRef(new Set<string>());
  const learnShown = useRef(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  // Between two parts the run stops on a card: what was just done, what is next, and a way to
  // end the day there (ADR-070). Shown when a part ends while the run is open, not on coming back.
  const [seenIdx, setSeenIdx] = useState<number | null>(null);
  const [between, setBetween] = useState<{ at: number; from: number } | null>(null);
  // The part left by the bar's own button ("Next part"): the person has just said what they want, so no card follows it.
  const [leftByHand, setLeftByHand] = useState<number | null>(null);
  // The item for a turn is chosen once: recording its attempt must not swap it for another mid-question.
  const turnLatch = useRef<{ idx: number; index: number; turn: DayTurn } | null>(null);
  /** The topic's own puzzles have run out today (the stream said so). */
  const topicPuzzlesOut = useRef(false);
  // Where this part's turns start, and the turn where the lesson's positions ran out: from there
  // on the practice goes on with his games (ADR-084).
  // The warm-up's positions answered before this visit (it is counted, so a reload goes on from
  // there), and this part's reviews so far, with whether the last turn was one (ADR-108).
  const partStart = useRef<{ idx: number; at: number; lessonOutAt: number | null; doneAt: number; reviews: number; afterReview: boolean } | null>(null);
  // The day's reviews asked on this visit: one failed now may fall due again within minutes.
  const reviewShown = useRef(new Set<string>());
  // The warm-up's turns on this visit: the practice's order counts without them, as the review part before it did (ADR-108).
  const warmTurns = useRef(0);
  // Review items due when the block started; kept stable for the whole block.
  const dueAtStart = useRef<typeof dueNow | null>(null);
  // The day's review is a fixed few, own games first (ADR-085); the rest of the pile waits.
  // Since ADR-108 the part is the warm-up, and the reviews come one at a time (see `warm`); a
  // play day, and a day planned before, still ask them in a row.
  const warm = block?.kind === 'review' && block.reviews !== undefined && (session?.kind ?? 'study') === 'study';
  if (block?.kind === 'review' && !warm && dueAtStart.current === null && learner.ready) dueAtStart.current = dayReview(dueNow, Date.now());
  if (block?.kind !== 'review') dueAtStart.current = null;

  useEffect(() => {
    // A day closed early is not counted as a finished session in the daily count.
    if (session?.status === 'done' && !session.endedEarly) sessionFinished(session.id);
    if (session && (session.status === 'done' || idx < 0)) go('today');
  }, [session, idx]);

  if (session === undefined || !learner.ready) return <div className="page"><p className="muted">Loading</p></div>;
  if (!session || !block) return <div className="page"><a className="back" href={href('today')}>Today</a><p>No session is running.</p></div>;

  const study = (session.kind ?? 'study') === 'study';
  if (seenIdx !== idx) {
    setSeenIdx(idx);
    // Not after a lesson: its own last card says "Continue to practice" and offers the same way out.
    if (study && seenIdx !== null && seenIdx >= 0 && idx > seenIdx && leftByHand !== seenIdx && session.blocks[seenIdx]?.kind !== 'learn') { pausedAt.current = idx; setBetween({ at: idx, from: seenIdx }); }
  }
  const untimed = block.kind === 'play' || block.kind === 'reflect';
  // Review, and practice planned since ADR-085, end on a count of positions: no clock, dots in the bar.
  const counted = block.kind === 'review' || (block.kind === 'apply' && !!block.positions);
  // The last part to be done: nothing after it is still to come (on a day of the rules the lesson is the last, ADR-067).
  const last = session.blocks.slice(idx + 1).every((b) => b.status === 'done' || b.status === 'skipped');
  const left = Math.max(0, block.budgetSec - spent);
  const timeUp = !untimed && !counted && left === 0;
  const finish = (how: 'done' | 'skipped' = 'done') => updateSession(db, session.id, (s) => (s.blocks[idx]?.status === 'done' || s.blocks[idx]?.status === 'skipped' ? s : completeBlock(s, idx, Date.now(), how)));
  const onAttempt = (a: Attempt) => {
    // A run's worth in positions, counted when its Next is pressed (ADR-093).
    if (a.exerciseKind === 'playout' || a.exerciseKind === 'opening-run') runWorth.current = positionWeight(a);
    void updateSession(db, session.id, (s) => addAttempt(s, idx, a.uuid, Date.now()));
  };
  const concept = block.conceptId ? CONCEPT_BY_ID.get(block.conceptId) ?? null : null;
  const seed = `${session.date}|${session.id}|${block.kind}`;
  // Never on the day of the lesson; the longest-waiting concept first; then stale passes (see checkForSession).
  const checkTarget = checkForSession(learner.statuses, now)?.concept ?? null;
  // One check per concept per session. The concept is latched when the check starts: passing
  // it removes the concept from the awaiting list, and the result screen must still be shown.
  const checkedThisSession = !!checkTarget && learner.events.some(
    (e) => e.conceptId === checkTarget.id && (e.type === 'check-passed' || e.type === 'check-failed') && e.ts >= session.createdAt,
  );
  // Decided once, on entering the test block, and kept, including the answer "no check today".
  // The clock ticks every minute and a check can fall due at any of them (a pass turning 21
  // days old, six hours since a lesson, midnight); deciding again on each tick replaced the
  // position on screen with a check.
  if (block.kind === 'test' && checkDecidedFor.current !== session.id && learner.ready) {
    checkDecidedFor.current = session.id;
    checkConcept.current = checkTarget && !checkedThisSession ? checkTarget : null;
  }
  const activeCheck = block.kind === 'test' && testPhase === 'check' ? checkConcept.current : null;
  const checkStatus = activeCheck ? learner.statuses.find((x) => x.concept.id === activeCheck.id) ?? null : null;
  // A lesson is read at the reader's pace: its clock counts up and never turns red or says the time is up
  // (a first lesson has two minutes on a ten-minute day, and the red clock read as failure; ADR-066).
  // The same for a topic's test, which is five positions however long the block is, and for the
  // last position (the owner's test of 1 December stood under "time is up" in a one-minute block; ADR-067).
  const reading = block.kind === 'learn' || !!activeCheck || stretch;
  const learnStatus = block.kind === 'learn' && concept ? learner.statuses.find((s) => s.concept.id === concept.id) : null;
  // On a day of the rules: the rules lesson that follows the one on screen, if any is left.
  const nextRules = block.kind === 'learn' && concept?.audience ? nextToLearn(learner.statuses.filter((s) => s.concept.audience), { online: true, newToChess: true }).pick : null;
  // Practice and test blocks: questions from the learner's own games alternate with puzzles.
  // In practice the answer is followed by the engine's line; in the test nothing is announced.
  const nextTestItem = () => {
    // Always move on first, also when the block's time is up: otherwise the question just
    // answered would still be the current one when the next block starts, and be asked again.
    senseShown.current.add(senseTurn?.id ?? moveTurn?.item.id ?? drillTurn?.id ?? '');
    const reviewed = turn?.kind === 'review';
    if (reviewed) reviewShown.current.add(turn.pick.itemId);
    if (partStart.current) {
      if (reviewed) partStart.current.reviews++;
      partStart.current.afterReview = reviewed;
    }
    if (warm) warmTurns.current++;
    setTestIndex((n) => n + 1);
    // Practice of a set number of positions (ADR-085): this one counts by its worth, on a day with a
    // lesson too (ADR-093, ADR-102), and the last one ends the part.
    // A review between practice positions is not one of the practice's (ADR-108).
    const worth = reviewed && block.kind === 'apply' ? 0 : runWorth.current ?? 1;
    runWorth.current = null;
    if (((block.kind === 'apply' && block.positions) || warm) && !stretch && worth > 0) void updateSession(db, session.id, (s) => countPosition(s, idx, Date.now(), worth));
    const then = afterTurn({ part: warm ? 'warmup' : block.kind === 'test' ? 'test' : 'apply', positions: warm ? warmLen() : block.positions || null, done: block.positionsDone ?? 0, worth, timeUp, last, stretch });
    // The day does not end on whatever came up last: one harder position closes it. It follows
    // the last part, which is the practice when a topic's test led the day (ADR-070).
    if (then === 'stretch') return setStretch(true);
    if (then === 'end') {
      // Without this the next item would be on screen for an instant before the block changes.
      setLeavingIdx(idx);
      void finish();
    }
  };
  /** A topic's test is over, or was put off: on with mixed positions, or straight to the last one when the time is used up. */
  const afterCheck = () => {
    checkConcept.current = null;
    setTestPhase('mixed');
    if (!timeUp) return;
    if (last) return setStretch(true);
    // A test that led the day and used its minutes: on to the next part.
    setLeavingIdx(idx);
    void finish();
  };
  const leaving = leavingIdx === idx;
  // Practice part, the turns that come from his own games, four by four (ADR-074): his move,
  // a move he missed in a game, his move, a question of sense. Until then a missed move was
  // never asked as new here: of 57 such positions in the owner's games, 11 had been asked.
  // The lesson's own positions come first, then his games and the lesson by turns (ADR-084).
  // Counted from the start of this part: the turns of a test earlier in the day do not count here.
  // The day's reviews (ADR-108): as many as were planned, less those already answered today in
  // this session, one at a time, own games first, none asked twice in the day (one missed falls
  // due again within minutes; the answers are read again after a reload).
  const sessionAttempts = learner.attempts.filter((a) => a.sessionId === session.id);
  const reviewed = new Set(sessionAttempts.filter((a) => a.context === 'review').map((a) => a.exerciseId));
  // A reload in the practice right after a review: the next turn is not a review too.
  const lastAnswer = sessionAttempts.reduce<Attempt | null>((m, a) => (m && m.ts >= a.ts ? m : a), null);
  if (partStart.current?.idx !== idx) partStart.current = { idx, at: testIndex, lessonOutAt: null, doneAt: block.positionsDone ?? 0, reviews: 0, afterReview: block.kind === 'apply' && lastAnswer?.context === 'review' };
  const reviewsPlanned = session.blocks.find((b) => b.kind === 'review' && b.reviews !== undefined)?.reviews ?? 0;
  const reviewsLeft = reviewsPlanned && Math.max(0, reviewsPlanned - reviewed.size);
  const pickReview = () => dayReview(dueNow.filter((d) => !reviewShown.current.has(d.itemId) && !reviewed.has(d.itemId)), Date.now(), 1)[0] ?? null;
  // The warm-up's length: its review is asked when one is left to ask.
  const warmLen = () => (turn?.kind === 'review' || (reviewsLeft > 0 && pickReview() !== null) ? warmupLength(1) : WARMUP);
  // A topic day (ADR-083): the lesson's topic asked by its name, from the pack from easy for two
  // thirds of the part, then the same pattern from his games, then his own moves; no questions of sense.
  const topicTask = block.kind === 'apply' && block.topic && concept?.task ? concept.task : null;
  // The turn on screen, chosen once for its index by the day's rules (src/schedule/turns.ts,
  // ADR-107): recording its attempt must not swap it for another mid-question. Not chosen while
  // a test is on, on the day's last position, or while the part is being left. Until his games
  // are loaded a turn is not kept (a topic day's is), so the first turn from his games can still
  // come once they are.
  const turn: DayTurn | null = (() => {
    if ((block.kind !== 'apply' && block.kind !== 'test' && !warm) || activeCheck || stretch || leaving) return null;
    if (turnLatch.current?.index === testIndex && turnLatch.current.idx === idx) return turnLatch.current.turn;
    const tried = () => new Set(learner.attempts.filter((a) => a.exerciseKind === 'own-game').map((a) => a.exerciseId));
    const met = () => seenPositions([...learner.attempts, ...[...senseShown.current].map((exerciseId) => ({ exerciseId }))]);
    const fresh = (d: DrillPosition, t: Set<string>, m: Set<string>) => !t.has(d.id) && !senseShown.current.has(d.id) && !m.has(positionOf(d.id) ?? '');
    const today = localDate(Date.now());
    const turnSeed = `${session.id}|${testIndex}`;
    const next = nextTurn<DayPicks>({
      part: warm ? 'warmup' : block.kind === 'test' ? 'test' : 'apply',
      index: testIndex - warmTurns.current,
      // The warm-up is counted, so a reload goes on from its positions done; the practice's turns count from this visit, as before ADR-108.
      offset: (warm ? partStart.current!.doneAt : 0) + testIndex - partStart.current!.at,
      lesson: !!concept,
      topic: !!topicTask,
      carry: !!block.carry,
      games: !!games,
      runOpen: runOpen(),
      lessonOutAt: partStart.current!.lessonOutAt,
      reviewsLeft,
      reviewsAsked: partStart.current!.reviews,
      afterReview: partStart.current!.afterReview,
    }, {
      topic: () => {
        const t = tried();
        const drillsLeft = !!games && topicDrills(games, concept!).some((d) => !t.has(d.id) && !senseShown.current.has(d.id));
        const moves = games ? movesToAsk(moveItems(games), learner.attempts, senseShown.current) : null;
        // Counted practice (ADR-085) shares its positions as the timed one shared its minutes.
        return topicTurn({ spentSec: block.positions ? block.positionsDone ?? 0 : block.spentSec, budgetSec: block.positions ?? block.budgetSec, puzzlesLeft: !topicPuzzlesOut.current, drillsLeft, movesLeft: !!moves && moves.owed.length + moves.fresh.length > 0 });
      },
      // The day's play-out from one of his games (ADR-086): six of his moves, each checked for safety.
      playout: () => playoutForDay(games!, learner.attempts, today, localDate, turnSeed),
      // The day's opening run (ADR-087): his side of a line he keeps losing early, from move 1.
      // Still loading the book or the repertoire: this turn goes to the next exercise.
      opening: () => (openingBook !== undefined && repertoire ? openingRunForDay(games!, learner.attempts, today, localDate, turnSeed) : null),
      // Not one already tried, and not a position met in another exercise (see src/schedule/position.ts).
      drill: (topic) => {
        const t = tried();
        const m = met();
        return (topic ? topicDrills(games!, concept!) : drillPositions(games!)).find((d) => fresh(d, t, m)) ?? null;
      },
      // One shown and left without an answer is asked first (ADR-060); then the newest games, with some variety among them.
      move: () => {
        const { owed, fresh: left } = movesToAsk(moveItems(games!), learner.attempts, senseShown.current);
        const item = owed.length ? owed[owed.length - 1] : left.length ? left[left.length - 1 - (hashOf(turnSeed) % Math.min(8, left.length))] : undefined;
        return item ? { item, ...clockFor(item.id) } : null;
      },
      // If one kind has run out, the other is asked instead of ending the turn empty.
      sense: (kind) => {
        const seen = new Set([...learner.attempts.filter((a) => a.exerciseKind === 'sense').map((a) => a.exerciseId), ...senseShown.current]);
        const m = met();
        const all = senseItemsFrom(games!).filter((x) => !m.has(`${x.gameId}:${x.ply}`));
        const other = kind === 'safe-or-not' ? 'chance-or-not' : 'safe-or-not';
        return pickSense(all, kind, seen, 2, turnSeed)[0] ?? pickSense(all, other, seen, 2, turnSeed)[0] ?? null;
      },
      review: pickReview,
      // A Maia puzzle (ADR-113): an unseen one of the turn's kind at his Maia rating.
      ...(maiaCurves && pool && maiaAt !== null
        ? {
            maia: (n: number): MaiaPick | null => {
              const kind = kindOfTurn(n);
              const puzzle = pickMaia(pool.puzzles, maiaCurves, maiaAt, kind, learner.seen, `${turnSeed}|maia`);
              const curve = puzzle ? maiaCurves.byId.get(puzzle.id) : undefined;
              return puzzle && curve ? { puzzle, curve, kind, rating: maiaAt, ratings: maiaCurves.ratings } : null;
            },
          }
        : {}),
    });
    if (games || topicTask || warm || next.kind === 'review' || next.kind === 'maia') turnLatch.current = { idx, index: testIndex, turn: next };
    return next;
  })();
  const playoutTurn = turn?.kind === 'playout' ? turn.pick : null;
  const openingTurn = turn?.kind === 'opening' ? turn.pick : null;
  const drillTurn = turn?.kind === 'drill' ? turn.pick : null;
  const moveTurn = turn?.kind === 'move' ? turn.pick : null;
  const senseTurn = turn?.kind === 'sense' ? turn.pick : null;

  const leave = () => { setLeftByHand(idx); void finish(block.spentSec > 0 || spent > 0 ? 'done' : 'skipped'); };
  if (between && between.at === idx) {
    const prev = session.blocks[between.from]!;
    const result = prev.kind === 'test' && prev.conceptId
      ? learner.events.filter((e) => e.conceptId === prev.conceptId && (e.type === 'check-passed' || e.type === 'check-failed') && e.ts >= session.createdAt).pop() ?? null
      : null;
    const answeredNow = answeredToday(learner.attempts, now);
    const nextTitle = block.kind === 'learn' ? `Lesson: ${concept?.title ?? ''}` : block.kind === 'test' ? (concept ? `Test: ${concept.title}` : 'Test') : block.carry ? 'Yesterday’s practice' : block.kind === 'apply' ? 'Practice' : BLOCK_NAME[block.kind];
    const nextLine = block.kind === 'test' ? 'Positions you have not seen, no hints.' : '';
    const go2 = () => { pausedAt.current = null; setBetween(null); };
    return (
      <RunFrame testid="session-run" attrs={{ 'data-block': 'between' }} back={{ href: href('today'), label: 'Today' }} title={`${cap(PART[prev.kind].replace('the ', ''))} done`}>
        <div className="between" data-testid="between" data-from={prev.kind} data-next={block.kind}>
          <Focus />
          <section className="done-card is-small">
            <span className="done-check" aria-hidden="true"><Tick size={24} /></span>
            <div className="done-title">
              <h2>{result?.type === 'check-passed' ? 'Test passed' : `${cap(PART[prev.kind].replace('the ', ''))} done`}</h2>
              <p className="muted" data-testid="between-what">
                {result
                  ? `${CONCEPT_BY_ID.get(prev.conceptId!)?.title ?? ''}${result.type === 'check-failed' ? ': not passed.' : ''}`
                  : prev.attemptUuids.length > 0 ? `${prev.attemptUuids.length} position${prev.attemptUuids.length === 1 ? '' : 's'}` : prev.kind === 'learn' && prev.conceptId ? CONCEPT_BY_ID.get(prev.conceptId)?.title : ''}
              </p>
            </div>
            {result?.type === 'check-passed' && <div className="done-stat is-course"><strong>{learnedCount(learner.statuses)}</strong><span>of {courseSize(isAdminLike())} topics learned</span></div>}
          </section>
          <section className="hero">
            <div className="hero-head"><p className="hero-kicker">Next</p><span>{block.kind === 'learn' ? '' : block.positions ? positionsText(block.positions) : `${Math.max(1, Math.round(block.budgetSec / 60))} min`}</span></div>
            <h2>{nextTitle}</h2>
            {nextLine && <p className="hero-line">{nextLine}</p>}
            <button className="hero-go" data-testid="between-continue" disabled={!armed} onClick={go2}>Continue</button>
          </section>
          <div className="between-end">
            <button className="link" data-testid="enough" disabled={!armed} onClick={() => void updateSession(db, session.id, (x) => endEarly(x, Date.now()))}>Enough for today</button>
            <p className="muted small" data-testid="enough-line">{countsLine(answeredNow)}</p>
          </div>
        </div>
      </RunFrame>
    );
  }
  return (
    <RunFrame testid="session-run" attrs={{ 'data-block': block.kind, 'data-stretch': String(stretch) }} back={{ href: href('today'), label: 'Today' }}
      title={`${idx + 1}. ${block.carry ? 'Yesterday' : BLOCK_NAME[block.kind]}`}
      clock={stretch ? undefined : counted ? (block.kind === 'apply' && block.positions ? <RunDots done={Math.min(block.positionsDone ?? 0, block.positions)} total={block.positions} /> : warm ? <RunDots done={Math.min(block.positionsDone ?? 0, warmLen())} total={warmLen()} /> : undefined) : <span className={`run-clock${timeUp && !reading ? ' is-up' : ''}`} data-testid="block-clock" data-up={timeUp && !reading} aria-label={untimed || reading ? 'Time spent in this part' : 'Time left in this part'}>{untimed || reading ? mins(spent) : timeUp ? <span data-testid="time-up">time is up</span> : mins(left)}</span>}
      side={<button className="quiet" data-testid="end-block" disabled={!armed} onClick={() => (last ? setConfirmEnd(true) : leave())}>{last ? 'End' : 'Next part'}</button>}>
      {confirmEnd && (
        <div className="run-confirm" data-testid="end-confirm">
          <p>{block.kind === 'reflect' ? 'End without saving these notes? The day’s session is closed.' : 'End today’s session now? What you did is saved.'}</p>
          <div className="actions">
            <button className="primary" data-testid="end-confirm-no" onClick={() => setConfirmEnd(false)}>Keep going</button>
            <button data-testid="end-confirm-yes" disabled={!armed} onClick={() => { setConfirmEnd(false); leave(); }}>End session</button>
          </div>
        </div>
      )}

      {block.kind === 'review' && !warm && dueAtStart.current && (
        <ReviewRunner due={dueAtStart.current} sessionId={session.id} counted onAttempt={onAttempt} onFinished={() => void finish()} />
      )}
      {/* The warm-up (ADR-108): two positions well under the level, from topics he has met, that do not move it; then one review. */}
      {warm && !leaving && pool && (
        <KeepLast>
          {turn?.kind === 'warmup' ? (
            <PuzzleStream
              key={`warm-${testIndex}`}
              limit={1}
              pick={(exclude, i) => {
                const s = pickTestConcept(learner.statuses, lastTestConcept.current);
                if (!s) return null;
                lastTestConcept.current = s.concept.id;
                return conceptPicker(pool.puzzles, s.concept, warmupAim(learner.level.level), `${seed}|warm|${testIndex}`)(exclude, i);
              }}
              context="warmup" conceptId={() => lastTestConcept.current}
              sessionId={session.id} allowHints seen={learner.seen}
              onAttempt={onAttempt} onFinished={nextTestItem}
            />
          ) : turn?.kind === 'review' ? (
            <ReviewRunner key={`review-${turn.pick.itemId}`} due={[turn.pick]} sessionId={session.id} single onAttempt={onAttempt} onFinished={nextTestItem} />
          ) : turn?.kind === 'empty' ? (
            // Back after its two positions with no review left to ask: nothing more is in the part.
            <div className="empty" data-testid="practice-empty"><div className="actions"><button className="primary" onClick={() => void finish()}>Continue</button></div></div>
          ) : null}
        </KeepLast>
      )}

      {block.kind === 'learn' && concept && (
        <>
          {/* Over the lesson only what is about it: a topic waiting for a connection is said in the day's plan (flag of 4 December). */}
          {isComeback(block) && block.notice && <p className="note" data-testid="comeback-notice">{block.notice}</p>}
          {learnStatus && learnStatus.stage === 'taught' && concept.audience && (
            // A rules lesson is done (ADR-067, on the board since ADR-079): the next one can follow at once, or the day ends here. No practice follows on a day of the rules.
            <div className="return-card" data-testid="learn-complete" ref={(el) => { if (el && !learnShown.current) { learnShown.current = true; el.scrollIntoView({ block: 'start' }); } }}>
              <p><strong>Lesson done.</strong></p>
              <div className="actions">
                {nextRules && <button data-testid="learn-enough" disabled={!armed} onClick={() => void finish()}>Enough for today</button>}
                {nextRules
                  ? <button className="primary" data-testid="learn-next-lesson" disabled={!armed} onClick={() => { learnShown.current = false; void updateSession(db, session.id, (x) => ({ ...x, updatedAt: Date.now(), blocks: x.blocks.map((b, j) => (j === idx ? { ...b, conceptId: nextRules.concept.id } : b)) })); }}>Next: {nextRules.concept.title}</button>
                  : <button className="primary" data-testid="learn-continue" disabled={!armed} onClick={() => void finish()}>Finish</button>}
              </div>
            </div>
          )}
          {learnStatus && (learnStatus.stage === 'taught' || learnStatus.stage === 'demonstrated') && !learnStatus.again && !concept.audience && (block.comeback !== 'games' || (learnStatus.lastTaughtAt ?? 0) >= session.createdAt) && (
            <div className="return-card" data-testid="learn-complete" ref={(el) => { if (el && !learnShown.current) { learnShown.current = true; el.scrollIntoView({ block: 'start' }); } }}>
              <p><strong>{learnStatus.stage === 'demonstrated' && !block.comeback ? 'Already demonstrated.' : 'Lesson studied.'}</strong></p>
              <div className="actions">
                {!last && <button data-testid="enough" disabled={!armed} onClick={() => void updateSession(db, session.id, (x) => endEarly(x, Date.now()))}>Enough for today</button>}
                <button className="primary" data-testid="learn-continue" disabled={!armed} onClick={() => void finish()}>{last ? 'Finish' : session.blocks.slice(idx + 1).find((b) => b.status === 'pending')?.kind === 'apply' ? 'Continue to practice' : 'Continue'}</button>
              </div>
            </div>
          )}
          <ConceptStudy key={concept.id} concept={concept} learner={learner} sessionId={session.id} embedded comeback={!!block.comeback} />
        </>
      )}

      {leaving && <p className="muted" data-testid="leaving-block">Moving on</p>}
      {/* One exercise at a time; the one before it stays reachable through "Last" in the bar. */}
      {block.kind === 'apply' && !leaving && !stretch && (
        <KeepLast>
          {turn?.kind === 'review' ? (
            <ReviewRunner key={`review-${turn.pick.itemId}`} due={[turn.pick]} sessionId={session.id} single onAttempt={onAttempt} onFinished={nextTestItem} />
          ) : turn?.kind === 'maia' ? (
            <MaiaTurn key={`maia-${turn.pick.puzzle.id}`} pick={turn.pick} sessionId={session.id} onAttempt={onAttempt} onDone={nextTestItem} />
          ) : playoutTurn ? (
            <PlayoutDrill key={playoutTurn.item.id} item={playoutTurn.item} game={playoutTurn.game} start={playoutTurn.start} level={playoutTurn.level} sessionId={session.id} context="apply" onRecorded={onAttempt} onDone={nextTestItem} />
          ) : openingTurn && games && repertoire && openingBook !== undefined ? (
            <OpeningRun key={`orun-${testIndex}`} side={openingTurn.side} script={openingTurn.script} seed={openingTurn.seed} book={openingBook} band={openingPrefs.band} entries={repertoire} games={games} sessionId={session.id} context="apply" onRecorded={onAttempt} onDone={nextTestItem} />
          ) : drillTurn ? (
            <OwnGameDrill key={drillTurn.id} drill={drillTurn} sessionId={session.id} context="apply" onRecorded={onAttempt} onDone={nextTestItem} topic={topicTask ? { conceptId: concept!.id, task: topicTask } : undefined} />
          ) : moveTurn ? (
            <OwnMoveDrill key={moveTurn.item.id} item={moveTurn.item} sessionId={session.id} context="apply" pace={moveTurn.pace} bank={moveTurn.bank} onRecorded={onAttempt} onDone={nextTestItem} />
          ) : senseTurn ? (
            <SenseDrill key={senseTurn.id} item={senseTurn} sessionId={session.id} context="apply" onRecorded={onAttempt} onDone={nextTestItem} />
          ) : turn?.kind === 'topic-empty' ? (
            <div className="empty" data-testid="practice-empty">
              <p>No unseen positions are left on this topic.</p>
              <div className="actions"><button className="primary" onClick={() => void finish()}>Continue</button></div>
            </div>
          ) : topicTask && concept ? (pool ? (
            <PuzzleStream
              key={`topic-${concept.id}-${testIndex}`}
              limit={1}
              task={topicTask}
              pick={topicPicker(pool.puzzles, concept, learner.level.level + routeShift(session.route), learner.attempts, `${seed}|${testIndex}`)}
              context="apply" conceptId={concept.id} sessionId={session.id} allowHints seen={learner.seen}
              onAttempt={onAttempt}
              onFinished={(why) => { if (why === 'exhausted') topicPuzzlesOut.current = true; nextTestItem(); }}
            />
          ) : null) : concept && partStart.current?.lessonOutAt == null ? (pool ? (
            <PuzzleStream
              key={`apply-${concept.id}-${testIndex}`}
              limit={1}
              pick={conceptPicker(pool.puzzles, concept, ladderAim(learner.level.level + routeShift(session.route), learner.attempts, Date.now()), `${seed}|${testIndex}`)}
              context="apply" conceptId={concept.id} sessionId={session.id} allowHints seen={learner.seen}
              onAttempt={onAttempt}
              onFinished={(why) => {
                // No unseen position of the lesson is left: the part goes on with his games, and ends when they are used up too.
                if (why === 'exhausted' && partStart.current) partStart.current.lessonOutAt = testIndex + 1 - partStart.current.at - partStart.current.reviews;
                nextTestItem();
              }}
            />
          ) : null) : (
            <div className="empty" data-testid="practice-empty">
              <p>{concept ? 'No unseen positions are left for this practice.' : games && games.length > 0 ? 'No unseen questions from your games are left.' : block.reason}</p>
              <div className="actions"><button className="primary" onClick={() => void finish()}>Continue</button></div>
            </div>
          )}
        </KeepLast>
      )}

      {block.kind === 'test' && pool && activeCheck && !testBegun && (
        <div className="check-result" data-testid="test-intro" data-concept={activeCheck.id}>
          <p className="kicker">Test</p>
          <h2>{activeCheck.title}</h2>
          <p>{activeCheck.assessment.kind === 'kpk-playout'
            ? `${KPK_CHECK.size} endings against the best defence, no help. ${KPK_CHECK.pass} right passes.`
            : `${CHECK.size} positions you have not seen, no hints. ${CHECK.pass} right passes.`}</p>
          {checkStatus && <p className="muted" data-testid="test-intro-when">{testWhen(checkStatus)}</p>}
          <div className="actions dock">
            <button data-testid="test-later" disabled={!armed} onClick={afterCheck}>Not today</button>
            <button className="primary" data-testid="test-start" disabled={!armed} onClick={() => setTestBegun(true)}>Start the test</button>
          </div>
        </div>
      )}
      {block.kind === 'test' && pool && activeCheck && testBegun && (
        <CheckRunner key={`check-${activeCheck.id}`} concept={activeCheck} learner={learner} sessionId={session.id} onDone={afterCheck} />
      )}
      {(block.kind === 'test' || block.kind === 'apply') && pool && !activeCheck && stretch && !leaving && (
        <PuzzleStream
          key="stretch"
          limit={1}
          pick={(exclude, i) => {
            const s = pickTestConcept(learner.statuses, lastTestConcept.current);
            if (!s) return null;
            lastTestConcept.current = s.concept.id;
            return conceptPicker(pool.puzzles, s.concept, stretchAim(learner.level.level), `${seed}|stretch`)(exclude, i);
          }}
          note={() => 'Last one, harder'}
          context="test" conceptId={() => lastTestConcept.current}
          sessionId={session.id} allowHints={false} seen={learner.seen}
          onAttempt={onAttempt} onFinished={() => { setLeavingIdx(idx); void finish(); }}
        />
      )}
      {block.kind === 'test' && pool && !activeCheck && !stretch && !leaving && (
        <KeepLast>
        {senseTurn ? (
          <SenseDrill key={senseTurn.id} item={senseTurn} sessionId={session.id} context="test" onRecorded={onAttempt} onDone={nextTestItem} />
        ) : (
          <PuzzleStream
            key={`mixed-${testIndex}`}
            limit={1}
            pick={(exclude, i) => {
              const s = pickTestConcept(learner.statuses, lastTestConcept.current);
              if (!s) return null;
              lastTestConcept.current = s.concept.id;
              return conceptPicker(pool.puzzles, s.concept, levelAim(learner.level.level), `${seed}|${testIndex}`)(exclude, i);
            }}
            context="test" conceptId={() => lastTestConcept.current}
            sessionId={session.id} allowHints={false} seen={learner.seen}
            onAttempt={onAttempt} onFinished={nextTestItem}
          />
        )}
        </KeepLast>
      )}

      {block.kind === 'play' && <PlayBlock onFinished={() => void finish()} />}
      {block.kind === 'reflect' && <ReflectBlock sessionId={session.id} onSaved={() => void finish()} />}

    </RunFrame>
  );
}

/** When the lesson behind a test was read, or when the test was last passed: one plain line under the test's name. */
function testWhen(s: ConceptStatus): string {
  const day = (ts: number) => new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  if (s.stage === 'demonstrated' && s.lastCheck) return s.lastCheck.passed ? `Passed on ${day(s.lastCheck.ts)}.` : `Asked again: not passed on ${day(s.lastCheck.ts)}.`;
  if (s.lastTaughtAt === null) return '';
  return s.taughtVia === 'self-reported-link' ? `You marked the lesson done on ${day(s.lastTaughtAt)}.` : `You read the lesson on ${day(s.lastTaughtAt)}.`;
}

/** Self-paced baseline sampler: unseen positions for each early concept until every one has two. */
export function BaselineRun({ learner }: { learner: Learner }) {
  const pool = usePool();
  const last = useRef<string | null>(null);
  const [stopped, setStopped] = useState(false);
  const progress = baselineProgress(learner.statuses);
  // Whether the baseline was already complete when this screen opened. While it is running,
  // the last position's first move completes the sample; the position must still be finished.
  const completeOnEntry = useRef<boolean | null>(null);
  if (!pool || !learner.ready) return <div className="page"><p className="muted">Loading positions</p></div>;
  completeOnEntry.current ??= progress.complete;

  if (completeOnEntry.current || stopped) {
    return (
      <div className="page" data-testid="baseline-result" data-complete={progress.complete}>
        <a className="back" href={href('today')}>Today</a>
        <h1>{progress.complete ? 'Early topics sampled' : 'Paused'}</h1>
        <p className="lede">{progress.sampled} of {progress.total} early topics have at least {DIAGNOSTIC.perConcept} new positions.</p>
        <table className="concept-table">
          <thead><tr><th scope="col">Topic</th><th scope="col">First try</th><th scope="col">Reading</th></tr></thead>
          <tbody>
            {progress.rows.map((r) => (
              <tr key={r.concept.id} data-testid={`baseline-${r.concept.id}`}>
                <th scope="row"><a href={href(`learn/${r.concept.id}`)}>{r.concept.title}</a></th>
                <td>{r.n === 0 ? <span className="muted">untested</span> : `${r.successes}/${r.n}`}</td>
                <td>{r.n === 0 ? '' : r.n >= DIAGNOSTIC.perConcept && r.successes === r.n ? <a href={href(`learn/${r.concept.id}`)}>pre-test to skip</a> : 'provisional'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="actions">
          <a className="button primary" href={href('today')}>Done</a>
          {!progress.complete && <button onClick={() => setStopped(false)}>Continue the baseline</button>}
        </div>
      </div>
    );
  }
  return (
    <RunFrame testid="baseline-run" back={{ href: href('today'), label: 'Today' }} title="Baseline"
      side={<><span className="run-note" data-testid="baseline-left">{progress.positionsLeft} left</span><button className="quiet" data-testid="baseline-stop" onClick={() => setStopped(true)}>Stop</button></>}>
      <PuzzleStream
        pick={(exclude, i) => {
          const c = nextBaselineConcept(learner.statuses, last.current);
          if (!c) {
            setStopped(true);
            return null;
          }
          last.current = c.id;
          return conceptPicker(pool.puzzles, c, learner.level.level, `baseline|${DIAGNOSTIC.version}`)(exclude, i);
        }}
        context="diagnostic" conceptId={() => last.current} sessionId={null} allowHints={false} seen={learner.seen}
        onFinished={() => setStopped(true)}
      />
    </RunFrame>
  );
}
