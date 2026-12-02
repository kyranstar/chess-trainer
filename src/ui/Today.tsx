import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { go, href } from '../app/router';
import { useAccount } from '../account/context';
import { greeting } from '../account/greeting';
import { InstallCard, KeepProgress } from '../account/KeepProgress';
import { currentRole } from '../account/role';
import { bumpTally, sessionFinished } from '../account/usage';
import { defaultLength, LENGTH_KEY } from '../app/firstDay';
import { ShareButton } from './Share';
import { type Learner, useDb, useDueReviews, useJournal, useAppCached, useNow, useOnline, usePack, usePool, useRecentSessions, useTodaySession } from '../app/store';
import { CONCEPT_BY_ID } from '../content';
import type { Concept } from '../content/types';
import { getMeta, newUuid, saveSession, setMeta, updateSession } from '../db/db';
import type { Attempt, BlockKind, GameJournalEntry, SessionBlock, SessionRecord } from '../db/types';
import { CHECK, checkForSession, type ConceptStatus, KPK_CHECK, nextToLearn, REFRESH_AFTER_DAYS } from '../learn/curriculum';
import { baselineProgress, DIAGNOSTIC, nextBaselineConcept } from '../learn/diagnostic';
import { activeBlockIndex, addAttempt, completeBlock, pickTestConcept, planPlaySession, planSession, RULES_FIRST, SESSION_LENGTHS, spend, suggestSessionKind } from '../schedule/session';
import { ConceptStudy } from './Learn';
import { useGames } from './Games';
import { PlayBlock, ReflectBlock } from './PlayDay';
import { SenseDrill, senseItemsFrom } from './Sense';
import { pickSense, type SenseItem } from '../games/sense';
import { ladderAim, levelAim, stretchAim } from '../puzzles/ladder';
import { CheckRunner, conceptPicker, PuzzleStream, ReviewRunner } from './runners';
import { useArmed, useScreenChange } from '../app/tapGuard';
import { type MoveItem, moveItems } from '../games/ownmove';
import { isTimed, TIMED_SECONDS } from '../schedule/pace';
import { OwnMoveDrill } from './OwnMove';
import { RunSummaryRows } from './Mix';
import { KeepLast, RunFrame } from './Stage';
import { movesToAsk, seenPositions } from '../schedule/position';

/** A small stable hash for choosing among a few candidates by turn. */
function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h ^ (h >>> 15)) >>> 0;
}

const BLOCK_NAME: Record<BlockKind, string> = { review: 'Review', learn: 'Learn', apply: 'Practice', test: 'Test', play: 'Play', reflect: 'Reflect' };
const mins = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** `ownGames`: whether the device holds games of the learner's own to ask about; without them the plan does not name any (ADR-066). */
function blockSubject(b: SessionBlock, ownGames: boolean): string {
  const c = b.conceptId ? CONCEPT_BY_ID.get(b.conceptId) : null;
  if (b.kind === 'review') return 'Positions you missed before';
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
        <li key={b.kind} className={`sheet-row is-${b.status}${i === activeIndex ? ' is-current' : ''}`} data-testid={`block-${b.kind}`} data-status={b.status}>
          <span className="sheet-no">{i + 1}</span>
          <div className="sheet-main">
            <p className="sheet-title">
              {BLOCK_NAME[b.kind]} <span className="sheet-subject">{blockSubject(b, ownGames)}</span>
            </p>
            {why && <p className="sheet-why">{b.reason}</p>}
            {b.notice && <p className="sheet-notice" data-testid={`notice-${b.kind}`}>{b.notice}</p>}
          </div>
          <span className="sheet-time">
            {b.status === 'skipped' ? (b.kind === 'review' && b.budgetSec === 0 ? 'nothing due' : b.reason === RULES_FIRST ? 'after the rules' : 'skipped') : b.status === 'done' ? `${Math.max(1, Math.round(b.spentSec / 60))} min` : `${Math.round(b.budgetSec / 60)} min`}
          </span>
        </li>
      ))}
    </ol>
  );
}

const RESULT_TEXT = { win: 'won', draw: 'drew', loss: 'lost' } as const;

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
      <p className="muted">These are your own notes. Once the game is fetched from Chess.com and analysed, its turning points appear under Progress, in “Your games”.</p>
      <div className="actions"><a className="button primary" href={href('progress')}>See progress</a></div>
    </section>
  );
}

function Summary({ session, learner }: { session: SessionRecord; learner: Learner }) {
  const ids = new Set(session.blocks.flatMap((b) => b.attemptUuids));
  const mine = learner.attempts.filter((a) => ids.has(a.uuid) || a.sessionId === session.id);
  const fresh = mine.filter((a) => a.exerciseKind === 'puzzle' && a.fresh && a.outcome !== 'skipped');
  const reviews = mine.filter((a) => a.scheduledReview && a.outcome !== 'skipped');
  const learn = session.blocks.find((b) => b.kind === 'learn');
  const concept = learn?.conceptId ? learner.statuses.find((s) => s.concept.id === learn.conceptId) : null;
  const checks = learner.events.filter((e) => (e.type === 'check-passed' || e.type === 'check-failed') && e.ts >= session.createdAt);
  const missed = mine.filter((a) => a.exerciseKind === 'puzzle' && a.outcome !== 'success' && a.outcome !== 'skipped').length;
  const total = session.blocks.reduce((t, b) => t + b.spentSec, 0);
  return (
    <section className="summary" data-testid="summary">
      <h2>Session finished: {Math.round(total / 60)} of {session.budgetMin} minutes</h2>
      <dl className="facts">
        <dt>New concept</dt>
        <dd>{concept ? `${concept.concept.title}: ${concept.stage === 'demonstrated' ? 'demonstrated' : concept.stage === 'taught' ? (concept.again ? 'its test was not passed; the lesson is still to read again' : concept.assessable ? 'studied; its test comes on a later day' : 'studied') : 'started'}` : (learn?.notice ?? 'None today')}</dd>
        {checks.length > 0 && (
          <>
            <dt>Tests</dt>
            <dd>{checks.map((c) => `${CONCEPT_BY_ID.get(c.conceptId)?.title}: ${c.type === 'check-passed' ? 'passed' : 'not passed'}`).join('; ')}</dd>
          </>
        )}
        <RunSummaryRows attempts={mine} omit={['puzzles', 'reviews']} />
        <dt>New puzzles</dt>
        <dd data-testid="summary-unseen">{fresh.length === 0 ? 'None in this session' : `${fresh.filter((a) => a.outcome === 'success').length} of ${fresh.length} solved first try`}</dd>
        <dt>Reviews</dt>
        <dd>{reviews.length === 0 ? 'None due' : `${reviews.filter((a) => a.outcome === 'success').length} of ${reviews.length} recalled`}</dd>
        {missed > 0 && (<><dt>Added to review</dt><dd>{missed} position{missed === 1 ? '' : 's'}, first due tomorrow</dd></>)}
      </dl>
      <div className="actions">
        <a className="button primary" data-testid="summary-mix" href={href('practice/run', { mode: 'mix' })}>Keep practising</a>
        <a className="button" href={href('progress')}>See progress</a>
      </div>
      <KeepProgress where="summary" />
      <p className="summary-share"><ShareButton quiet /></p>
    </section>
  );
}

/** The way to the Account page, in the corner of Today (ADR-063): the account's initial, or for a guest a plain figure (ADR-066). */
function AccountLink({ name, guest }: { name: string; guest: boolean }) {
  return (
    <a className="account-link" data-testid="account-link" href={href('account')} aria-label="Account">
      {guest
        ? <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></svg>
        : (name.trim()[0] ?? '?').toUpperCase()}
    </a>
  );
}

/** A guest is asked to sign in on Today once this many positions have been answered. */
const KEEP_AFTER = 10;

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

  const preview = useMemo(
    () => planSession({ id: 'preview', now, budgetMin: length, statuses: learner.statuses, dueCount: due.length, online, ownGames, newToChess: learner.newToChess }),
    [now, length, learner.statuses, due.length, online, ownGames],
  );

  if (session === undefined || !learner.ready || chosen === undefined || finished === undefined || username === undefined) return <div className="page"><p className="muted">Loading</p></div>;

  async function start(kind: 'study' | 'play') {
    if (starting.current) return; // a second tap must not plan a second session
    starting.current = true;
    const s = kind === 'play'
      ? planPlaySession({ id: newUuid(), now: Date.now(), dueCount: due.length })
      : planSession({ id: newUuid(), now: Date.now(), budgetMin: length, statuses: learner.statuses, dueCount: due.length, online, ownGames, newToChess: learner.newToChess });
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
      <div className="page" data-testid="today" data-state="unplanned">
        <div className="page-head"><p className="kicker">{dateLabel}</p>{account && <AccountLink name={account.name} guest={account.guest} />}</div>
        {account ? <h1 data-testid="greeting">{greeting(new Date(now), account.name)}</h1> : <h1>Today</h1>}
        {/* One card: the day's plan is the reason for its one main button (ADR-064). The buttons keep
            their places and sizes when the suggestion changes a moment after launch (a game fetched
            from Chess.com counts as a play day); only which one is filled changes (ADR-051). */}
        <section className="card today-card" data-testid="today-card">
          <div className="today-card-head">
            {/* The heading says a play day in the same line, so nothing below it moves when the suggestion changes. */}
            <h2>{suggestion.kind === 'play' ? 'Today is a play day' : 'Today’s training'}</h2>
            <span className="muted" data-testid="today-length">{length} min</span>
          </div>
          <Scoresheet session={preview} activeIndex={-1} ownGames={ownGames} />
          <button className={suggestion.kind === 'study' ? 'primary big' : 'big'} data-testid="start-session" disabled={!packReady} onClick={() => void start('study')}>Start training</button>
        </section>
        <div className="today-secondary">
          <a className="button big" data-testid="start-mix" href={href('practice/run', { mode: 'mix' })}>Just practise</a>
          {plays && <button className={suggestion.kind === 'play' ? 'primary big' : 'big'} data-testid="start-play" onClick={() => void start('play')}>Play a game</button>}
        </div>
        <p className="muted small" data-testid="suggestion" data-kind={suggestion.kind} hidden={suggestion.kind === 'study'}>{suggestion.reason}</p>
        {/* Asked only once there is something to keep (ADR-066). */}
        {learner.attempts.length >= KEEP_AFTER && <KeepProgress where="today" />}
        <InstallCard where="today" />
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
  return (
    <div className="page" data-testid="today" data-state={session.status}>
      <div className="page-head"><p className="kicker">{dateLabel}</p>{account && <AccountLink name={account.name} guest={account.guest} />}</div>
      {account ? <h1 data-testid="greeting">{greeting(new Date(now), account.name)}</h1> : <h1>Today</h1>}
      {session.status === 'done' ? (
        session.kind === 'play' ? <PlaySummary session={session} entry={journal.find((j) => j.sessionId === session.id)} /> : <Summary session={session} learner={learner} />
      ) : (
        <div className="actions">
          <a className="button primary big" data-testid="resume-session" href={href('today/run')}>
            {session.blocks.some((b) => b.spentSec > 0 || b.status === 'done') ? `Resume: ${BLOCK_NAME[session.blocks[idx]!.kind]}` : 'Begin'}
          </a>
        </div>
      )}
      <Scoresheet session={session} activeIndex={idx} ownGames={ownGames} />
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

export function SessionRun({ learner }: { learner: Learner }) {
  const db = useDb();
  const session = useTodaySession();
  const pool = usePool();
  const now = useNow();
  const dueNow = useDueReviews(learner.reviews, now);
  const idx = session ? activeBlockIndex(session) : -1;
  const block = session && idx >= 0 ? session.blocks[idx]! : null;
  const spent = useBlockClock(session ?? null, Math.max(idx, 0), !!block);
  const [testPhase, setTestPhase] = useState<'check' | 'mixed'>('check');
  // A topic's test is named and begun by the person (ADR-067); it used to start by itself, unnamed.
  const [testBegun, setTestBegun] = useState(false);
  // The session's last position is one above the level, and says so (ADR-067).
  const [stretch, setStretch] = useState(false);
  const lastTestConcept = useRef<string | null>(null);
  const checkConcept = useRef<Concept | null>(null);
  const checkDecidedFor = useRef<string | null>(null);
  useScreenChange(`${session?.id ?? ''}|${idx}`);
  const armed = useArmed();
  // Set while a block is being closed because its time is up: nothing new is put on screen in between.
  const [leavingIdx, setLeavingIdx] = useState<number | null>(null);
  const games = useGames();
  const [testIndex, setTestIndex] = useState(0);
  const senseShown = useRef(new Set<string>());
  const learnShown = useRef(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  // The item for a turn is chosen once: recording its attempt must not swap it for another mid-question.
  const senseLatch = useRef<{ index: number; item: SenseItem | null } | null>(null);
  const moveLatch = useRef<{ index: number; pick: { item: MoveItem; pace: number } | null } | null>(null);
  // Review items due when the block started; kept stable for the whole block.
  const dueAtStart = useRef<typeof dueNow | null>(null);
  if (block?.kind === 'review' && dueAtStart.current === null && learner.ready) dueAtStart.current = dueNow;
  if (block?.kind !== 'review') dueAtStart.current = null;

  useEffect(() => {
    if (session?.status === 'done') sessionFinished(session.id);
    if (session && (session.status === 'done' || idx < 0)) go('today');
  }, [session, idx]);

  if (session === undefined || !learner.ready) return <div className="page"><p className="muted">Loading</p></div>;
  if (!session || !block) return <div className="page"><a className="back" href={href('today')}>Today</a><p>No session is running.</p></div>;

  const untimed = block.kind === 'play' || block.kind === 'reflect';
  const left = Math.max(0, block.budgetSec - spent);
  const timeUp = !untimed && left === 0;
  const finish = (how: 'done' | 'skipped' = 'done') => updateSession(db, session.id, (s) => (s.blocks[idx]?.status === 'done' || s.blocks[idx]?.status === 'skipped' ? s : completeBlock(s, idx, Date.now(), how)));
  const onAttempt = (a: Attempt) => void updateSession(db, session.id, (s) => addAttempt(s, idx, a.uuid, Date.now()));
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
    senseShown.current.add(senseTurn?.id ?? moveTurn?.item.id ?? '');
    setTestIndex((n) => n + 1);
    if (timeUp) {
      // The test block does not end on whatever came up last: one harder position closes the session.
      if (block.kind === 'test' && !stretch) return setStretch(true);
      // Without this the next item would be on screen for an instant before the block changes.
      setLeavingIdx(idx);
      void finish();
    }
  };
  /** A topic's test is over, or was put off: on with mixed positions, or straight to the last one when the time is used up. */
  const afterCheck = () => {
    checkConcept.current = null;
    setTestPhase('mixed');
    if (timeUp) setStretch(true);
  };
  const leaving = leavingIdx === idx;
  // Practice block: two of every three own-game turns are "Your move" (his own move in an
  // ordinary position from his games), when such positions exist. Chosen once per turn.
  const moveTurn: { item: MoveItem; pace: number } | null = (() => {
    if (block.kind !== 'apply' || !games || leaving) return null;
    if (testIndex % 2 === 1 && concept) return null;
    if (moveLatch.current?.index === testIndex) return moveLatch.current.pick;
    let pick: { item: MoveItem; pace: number } | null = null;
    if (Math.floor(testIndex / 2) % 3 !== 2) {
      // A position already met in another exercise is not asked again as a new one (see
      // src/schedule/position.ts); one that was shown and left without an answer is asked
      // first (ADR-060); then the newest games, with some variety among them.
      const { owed, fresh: left } = movesToAsk(moveItems(games), learner.attempts, senseShown.current);
      const item = owed.length ? owed[owed.length - 1] : left.length ? left[left.length - 1 - (hashOf(`${session.id}|${testIndex}`) % Math.min(8, left.length))] : undefined;
      if (item) pick = { item, pace: isTimed(item.id) ? TIMED_SECONDS : 0 };
    }
    moveLatch.current = { index: testIndex, pick };
    return pick;
  })();
  const senseTurn: SenseItem | null = (() => {
    if ((block.kind !== 'test' && block.kind !== 'apply') || activeCheck || stretch || !games || leaving || moveTurn) return null;
    // With no concept to practise, every turn of the practice block comes from the learner's games.
    if (testIndex % 2 === 1 && !(block.kind === 'apply' && !concept)) return null;
    const seen = new Set([...learner.attempts.filter((a) => a.exerciseKind === 'sense').map((a) => a.exerciseId), ...senseShown.current]);
    const kind = Math.floor(testIndex / 2) % 2 === 0 ? 'safe-or-not' : 'chance-or-not';
    if (senseLatch.current?.index === testIndex) return senseLatch.current.item;
    const met = seenPositions([...learner.attempts, ...[...senseShown.current].map((exerciseId) => ({ exerciseId }))]);
    const all = senseItemsFrom(games).filter((x) => !met.has(`${x.gameId}:${x.ply}`));
    const other = kind === 'safe-or-not' ? 'chance-or-not' : 'safe-or-not';
    // If one kind has run out, the other is asked instead of ending the turn empty.
    const item = pickSense(all, kind, seen, 2, `${session.id}|${testIndex}`)[0] ?? pickSense(all, other, seen, 2, `${session.id}|${testIndex}`)[0] ?? null;
    senseLatch.current = { index: testIndex, item };
    return item;
  })();

  // The last part to be done: nothing after it is still to come (on a day of the rules the lesson is the last, ADR-067).
  const last = session.blocks.slice(idx + 1).every((b) => b.status === 'done' || b.status === 'skipped');
  const leave = () => void finish(block.spentSec > 0 || spent > 0 ? 'done' : 'skipped');
  return (
    <RunFrame testid="session-run" attrs={{ 'data-block': block.kind }} back={{ href: href('today'), label: 'Today' }}
      title={`${idx + 1}. ${BLOCK_NAME[block.kind]}`}
      clock={stretch ? undefined : <span className={`run-clock${timeUp && !reading ? ' is-up' : ''}`} data-testid="block-clock" data-up={timeUp && !reading} aria-label={untimed || reading ? 'Time spent in this part' : 'Time left in this part'}>{untimed || reading ? mins(spent) : timeUp ? <span data-testid="time-up">time is up</span> : mins(left)}</span>}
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

      {block.kind === 'review' && dueAtStart.current && (
        <ReviewRunner due={dueAtStart.current} sessionId={session.id} stop={timeUp} onAttempt={onAttempt} onFinished={() => void finish()} />
      )}

      {block.kind === 'learn' && concept && (
        <>
          {block.notice && <p className="note">{block.notice}</p>}
          {learnStatus && learnStatus.stage === 'taught' && concept.audience && (
            // A rules lesson is read (ADR-067): the next one can follow at once, or the day ends here. No practice follows on a day of the rules.
            <div className="return-card" data-testid="learn-complete" ref={(el) => { if (el && !learnShown.current) { learnShown.current = true; el.scrollIntoView({ block: 'start' }); } }}>
              <p><strong>Lesson read.</strong>{nextRules ? '' : ' That is all of the rules. Positions to solve begin with the next training.'}</p>
              <div className="actions">
                {nextRules && <button data-testid="learn-enough" disabled={!armed} onClick={() => void finish()}>Enough for today</button>}
                {nextRules
                  ? <button className="primary" data-testid="learn-next-lesson" disabled={!armed} onClick={() => { learnShown.current = false; void updateSession(db, session.id, (x) => ({ ...x, updatedAt: Date.now(), blocks: x.blocks.map((b, j) => (j === idx ? { ...b, conceptId: nextRules.concept.id } : b)) })); }}>Next: {nextRules.concept.title}</button>
                  : <button className="primary" data-testid="learn-continue" disabled={!armed} onClick={() => void finish()}>Finish</button>}
              </div>
            </div>
          )}
          {learnStatus && (learnStatus.stage === 'taught' || learnStatus.stage === 'demonstrated') && !learnStatus.again && !concept.audience && (
            <div className="return-card" data-testid="learn-complete" ref={(el) => { if (el && !learnShown.current) { learnShown.current = true; el.scrollIntoView({ block: 'start' }); } }}>
              <p><strong>{learnStatus.stage === 'demonstrated' ? 'Already demonstrated.' : 'Lesson studied.'}</strong>{learnStatus.assessable && learnStatus.stage === 'taught' ? ' Its test comes on a later day.' : ''}</p>
              <div className="actions"><button className="primary" data-testid="learn-continue" disabled={!armed} onClick={() => void finish()}>Continue to practice</button></div>
            </div>
          )}
          <ConceptStudy key={concept.id} concept={concept} learner={learner} sessionId={session.id} embedded />
        </>
      )}

      {leaving && <p className="muted" data-testid="leaving-block">Moving on</p>}
      {/* One exercise at a time; the one before it stays reachable through "Last" in the bar. */}
      {block.kind === 'apply' && !leaving && (
        <KeepLast>
          {moveTurn ? (
            <OwnMoveDrill key={moveTurn.item.id} item={moveTurn.item} sessionId={session.id} context="apply" pace={moveTurn.pace} onRecorded={onAttempt} onDone={nextTestItem} />
          ) : senseTurn ? (
            <SenseDrill key={senseTurn.id} item={senseTurn} sessionId={session.id} context="apply" onRecorded={onAttempt} onDone={nextTestItem} />
          ) : concept ? (pool ? (
            <PuzzleStream
              key={`apply-${concept.id}-${testIndex}`}
              limit={1}
              pick={conceptPicker(pool.puzzles, concept, ladderAim(learner.level.level, learner.attempts, Date.now()), `${seed}|${testIndex}`)}
              context="apply" conceptId={concept.id} sessionId={session.id} allowHints seen={learner.seen}
              onAttempt={onAttempt}
              onFinished={(why) => (why === 'exhausted' ? void finish() : nextTestItem())}
            />
          ) : null) : (
            <div className="empty" data-testid="practice-empty">
              <p>{games && games.length > 0 ? 'No unseen questions from your games are left for now. More appear as new games are fetched and analysed.' : block.reason}</p>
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
      {block.kind === 'test' && pool && !activeCheck && stretch && !leaving && (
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
  if (s.stage === 'demonstrated' && s.lastCheck) return s.lastCheck.passed ? `Passed on ${day(s.lastCheck.ts)}. A passed test is asked again after ${REFRESH_AFTER_DAYS} days.` : `Asked again: not passed on ${day(s.lastCheck.ts)}.`;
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
        <p className="lede">{progress.sampled} of {progress.total} early topics have at least {DIAGNOSTIC.perConcept} new positions. Two positions cannot show strength or weakness; they only tell the app where to look next.</p>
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
        <p className="definition-small">“Pre-test to skip” appears when every sampled position was solved first try: the 5-position check on the concept page decides, not this sampler.</p>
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
