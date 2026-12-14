import { type ReactElement, useEffect, useMemo, useRef, useState } from 'react';
import { isPlayoutId } from '../games/playout';
import { PlayoutReview } from './Playout';
import { isOrunId } from '../openings/run';
import { OpeningRunReview } from './OpeningRun';
import { CONCEPT_BY_ID, conceptOpenings, conceptThemes, LESSON_BY_ID } from '../content';
import type { Concept } from '../content/types';
import { recordLessonEvent } from '../db/db';
import type { Attempt, AttemptContext, ReviewState } from '../db/types';
import { CHECK, checkBand, checkRubric, checkTarget, gradeCheck, KPK_CHECK } from '../learn/curriculum';
import type { Aim } from '../puzzles/ladder';
import { drawCheck, selectPuzzles } from '../puzzles/select';
import { topicAim, topicPuzzles } from '../puzzles/topicLadder';
import type { Puzzle } from '../puzzles/types';
import { type Learner, useDb, usePool } from '../app/store';
import { reviewOrder } from '../schedule/mix';
import { type OwnReview, ownGameReview } from '../games/reviewItem';
import { positionOf, reviewKey } from '../schedule/position';
import { drillId } from '../openings/repertoire';
import { OwnGameDrill, useGames } from './Games';
import { OwnMoveDrill } from './OwnMove';
import { KpkDrill, type KpkGoal, kpkCheckSet } from './Kpk';
import { LessonTry } from './LessonPlayer';
import { modernLesson } from '../learn/notation';
import { OpeningDrill, useOpeningBook, useOpeningPrefs, useStoredRepertoire } from './Openings';
import { SenseDrill } from './Sense';
import { PuzzlePlayer } from './PuzzlePlayer';
import { Ask, KeepLast, useRunNote, useRunProgress } from './Stage';

export type Picker = (exclude: Set<string>, index: number) => Puzzle | null;

/** Runs puzzles one after another, asking `pick` for each next one. */
export function PuzzleStream(props: {
  pick: Picker;
  context: AttemptContext;
  conceptId: string | null | ((p: Puzzle) => string | null);
  sessionId: string | null;
  allowHints: boolean;
  /** Offer "Try a move" before an answer after this long, where hints are off (the mix; ADR-072). */
  stepsAfterMs?: number;
  /** A count for the run bar, given the number of positions finished so far. */
  note?: (done: number) => string;
  seen: Set<string>;
  /** Stop offering more (time is up); the current position can still be finished. */
  stop?: boolean;
  limit?: number;
  onAttempt?: (a: Attempt) => void;
  onFinished: (reason: 'limit' | 'stopped' | 'exhausted') => void;
  nextLabel?: string;
  /** The topic's task line: each position is asked by name (ADR-083). */
  task?: string;
}) {
  const pool = usePool();
  const shown = useRef(new Set<string>());
  const [count, setCount] = useState(0);
  const [current, setCurrent] = useState<Puzzle | null | undefined>(undefined);
  const propsRef = useRef(props);
  propsRef.current = props;
  useRunNote(props.note && current ? props.note(count) : null);

  function next(n: number) {
    const p = propsRef.current;
    if (p.limit !== undefined && n >= p.limit) return p.onFinished('limit');
    if (p.stop && n > 0) return p.onFinished('stopped');
    const exclude = new Set([...p.seen, ...shown.current]);
    const puzzle = p.pick(exclude, n);
    if (!puzzle) {
      setCurrent(null);
      return;
    }
    shown.current.add(puzzle.id);
    setCurrent(puzzle);
  }

  useEffect(() => {
    if (pool && current === undefined) next(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool]);

  if (!pool || current === undefined) return <p className="muted">Loading positions</p>;
  if (current === null) {
    return (
      <KeepLast>
        <div className="empty" data-testid="stream-empty">
          <p>No unseen positions are left for this selection in the installed pack.</p>
          <div className="actions"><button className="primary" onClick={() => props.onFinished('exhausted')}>Continue</button></div>
        </div>
      </KeepLast>
    );
  }
  const conceptId = typeof props.conceptId === 'function' ? props.conceptId(current) : props.conceptId;
  return (
    <KeepLast>
    <PuzzlePlayer
      key={current.id}
      puzzle={current}
      context={props.context}
      conceptId={conceptId}
      sessionId={props.sessionId}
      packVersion={pool.version}
      allowHints={props.allowHints}
      stepsAfterMs={props.stepsAfterMs}
      onRecorded={props.onAttempt}
      nextLabel={props.nextLabel}
      task={props.task}
      onNext={() => {
        const n = count + 1;
        setCount(n);
        next(n);
      }}
    />
    </KeepLast>
  );
}

/** Picker for unseen puzzles of one concept, aimed as src/puzzles/ladder.ts says (or at a plain rating). */
export function conceptPicker(pool: Puzzle[], concept: Concept, aim: number | Aim, seed: string): Picker {
  // No filter would mean "any puzzle": a concept without puzzle tags has nothing to pick.
  if (conceptThemes(concept).length === 0 && conceptOpenings(concept).length === 0) return () => null;
  const how = typeof aim === 'number' ? { target: aim } : aim;
  return (exclude, i) =>
    selectPuzzles(pool, { themes: conceptThemes(concept), openings: conceptOpenings(concept), ...how, count: 1, exclude, seed: `${seed}|${i}` })[0] ?? null;
}

/** Picker for the named practice after a topic's lesson (ADR-083): its own puzzles, from easy, on the topic ladder. */
export function topicPicker(pool: Puzzle[], concept: Concept, level: number, attempts: Attempt[], seed: string): Picker {
  const own = topicPuzzles(pool, concept);
  const aim = topicAim(concept, level, pool, attempts);
  return (exclude, i) => selectPuzzles(own, { ...aim, count: 1, exclude, seed: `${seed}|${i}` })[0] ?? null;
}

/** The check for concepts assessed by exact endgame play-outs. */
function KpkCheckRunner({ concept, learner, sessionId, onDone }: { concept: Concept; learner: Learner; sessionId: string | null; onDone: (passed: boolean | null) => void }) {
  const db = useDb();
  const attempts = useRef<Attempt[]>([]);
  const [i, setI] = useState(0);
  const [result, setResult] = useState<ReturnType<typeof gradeCheck> | null>(null);
  useRunNote(result ? null : `Test ${Math.min(i + 1, KPK_CHECK.size)} of ${KPK_CHECK.size}`);
  const set = useMemo(
    () => kpkCheckSet(new Set(learner.attempts.filter((a) => a.exerciseKind === 'endgame').map((a) => a.exerciseId)), KPK_CHECK.size),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [concept.id],
  );
  if (set.length < KPK_CHECK.size) {
    return (
      <div className="empty" data-testid="check-unavailable">
        <h2>Test not available</h2>
        <p>A fair test needs {KPK_CHECK.size} endgame starts you have never seen; only {set.length} are left.</p>
        <div className="actions"><button className="primary" onClick={() => onDone(null)}>Back</button></div>
      </div>
    );
  }
  if (result) {
    return (
      <div className="check-result" data-testid="check-result" data-passed={result.passed}>
        <p className="kicker">Test: {concept.title}</p>
        <h2>{result.passed ? 'Passed' : 'Not passed yet'}: {result.correct} of {result.total} played out correctly</h2>
        {!result.passed && <p>It needs {KPK_CHECK.pass} of {KPK_CHECK.size}.</p>}
        <div className="actions dock"><button className="primary" data-testid="check-done" onClick={() => onDone(result.passed)}>Continue</button></div>
      </div>
    );
  }
  const item = set[i]!;
  return (
    <KpkDrill
      key={`${item.goal}:${item.start}`} start={item.start} goal={item.goal} sessionId={sessionId} context="check" allowShow={false}
      onRecorded={(a) => attempts.current.push(a)}
      onDone={() => {
        if (i + 1 < KPK_CHECK.size) return setI(i + 1);
        const decided = attempts.current;
        const correct = decided.filter((a) => a.outcome === 'success').length;
        const g = { complete: true, passed: correct >= KPK_CHECK.pass, correct, total: decided.length };
        void recordLessonEvent(db, {
          conceptId: concept.id, lessonId: null, url: null, type: g.passed ? 'check-passed' : 'check-failed', ts: Date.now(),
          detail: { correct: g.correct, total: g.total, attemptUuids: decided.map((a) => a.uuid), rubric: KPK_CHECK.rubric },
        }).then(() => setResult(g));
      }}
    />
  );
}

/** A check interrupted (by a reload) within this time is resumed with the answers already given. */
const CHECK_RESUME_MS = 2 * 3_600_000;

/** The independent check: a fixed-size set of unseen puzzles in a fixed rating band, no hints. */
export function CheckRunner(props: { concept: Concept; learner: Learner; sessionId: string | null; onDone: (passed: boolean | null) => void }) {
  return props.concept.assessment.kind === 'kpk-playout' ? <KpkCheckRunner {...props} /> : <PuzzleCheckRunner {...props} />;
}

function PuzzleCheckRunner({ concept, learner, sessionId, onDone }: { concept: Concept; learner: Learner; sessionId: string | null; onDone: (passed: boolean | null) => void }) {
  const db = useDb();
  const pool = usePool();
  const attempts = useRef<Attempt[]>([]);
  const [result, setResult] = useState<ReturnType<typeof gradeCheck> | null>(null);
  const priorChecks = learner.events.filter((e) => e.conceptId === concept.id && (e.type === 'check-passed' || e.type === 'check-failed')).length;
  // Drawn once and kept: answering a position adds it to "seen", and drawing again would
  // change the set (or run out of positions) in the middle of the check.
  const drawn = useRef<Puzzle[] | null>(null);
  // Answers already given in this check count. The page can be reloaded in the middle (iOS
  // does it when the app has been in the background): starting again from nothing let a
  // check with a miss in it be passed on five fresh positions.
  const carried = useRef<Attempt[] | null>(null);
  if (carried.current === null) {
    const lastGraded = learner.events.filter((e) => e.conceptId === concept.id && (e.type === 'check-passed' || e.type === 'check-failed')).reduce((t, e) => Math.max(t, e.ts), 0);
    const since = Math.max(lastGraded, Date.now() - CHECK_RESUME_MS);
    carried.current = learner.attempts
      .filter((a) => a.context === 'check' && a.conceptId === concept.id && a.exerciseKind === 'puzzle' && a.outcome !== 'skipped' && a.ts > since)
      .sort((a, b) => a.ts - b.ts)
      .slice(0, CHECK.size);
    attempts.current = [...carried.current];
  }
  const remaining = CHECK.size - carried.current.length;
  // Fixed when the check begins: answering its positions moves the level, not the check. The
  // band reaches upward where the topic has too few positions in it (see drawCheck), and the
  // band it ended with is the one recorded.
  const bandRef = useRef(checkBand(learner.level));
  if (pool && drawn.current === null) {
    const draw = drawCheck(pool.puzzles, {
      themes: conceptThemes(concept), openings: conceptOpenings(concept), band: bandRef.current, reach: CHECK.reach, target: checkTarget(bandRef.current, learner.level.level),
      count: remaining, exclude: learner.seen, seed: `check|${concept.id}|${priorChecks}|${carried.current.length}`,
    });
    drawn.current = draw.set;
    bandRef.current = draw.band;
  }
  const band = bandRef.current;
  const set = drawn.current;
  const grade = () => {
    const g = gradeCheck(attempts.current);
    void recordLessonEvent(db, {
      conceptId: concept.id, lessonId: null, url: null, type: g.passed ? 'check-passed' : 'check-failed', ts: Date.now(),
      detail: { correct: g.correct, total: g.total, attemptUuids: attempts.current.map((a) => a.uuid), rubric: checkRubric(band) },
    }).then(() => setResult(g));
  };
  // All five were answered before the reload and only the grading was lost.
  const gradedOnce = useRef(false);
  useEffect(() => {
    if (remaining === 0 && !gradedOnce.current) {
      gradedOnce.current = true;
      grade();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining]);

  if (!pool || !set) return <p className="muted">Loading positions</p>;
  if (set.length < remaining) {
    return (
      <div className="empty" data-testid="check-unavailable">
        <h2>Test not available</h2>
        <p>A fair test needs {CHECK.size} positions you have never seen, rated {band.lo}–{band.hi - 1}. Only {set.length} are left for “{concept.title}” in the installed pack.</p>
        <div className="actions"><button className="primary" onClick={() => onDone(null)}>Back</button></div>
      </div>
    );
  }
  if (result) {
    return (
      <div className="check-result" data-testid="check-result" data-passed={result.passed}>
        <p className="kicker">Test: {concept.title}</p>
        <h2>{result.passed ? 'Passed' : 'Not passed yet'}: {result.correct} of {result.total} solved first try</h2>
        {!result.passed && <p>It needs {CHECK.pass} of {CHECK.size}.</p>}
        <div className="actions dock"><button className="primary" data-testid="check-done" onClick={() => onDone(result.passed)}>Continue</button></div>
      </div>
    );
  }
  return (
    <PuzzleStream
      pick={(_ex, i) => set[i] ?? null}
      limit={remaining}
      context="check"
      conceptId={concept.id}
      sessionId={sessionId}
      allowHints={false}
      seen={new Set()}
      note={(done) => `Test ${Math.min(carried.current!.length + done + 1, CHECK.size)} of ${CHECK.size}`}
      onAttempt={(a) => attempts.current.push(a)}
      onFinished={grade}
    />
  );
}

/** Works through review items that are due, oldest first. */
export function ReviewRunner({ due, sessionId, stop, onAttempt, onFinished, single, uncounted, counted }: {
  due: ReviewState[]; sessionId: string | null; stop?: boolean; onAttempt?: (a: Attempt) => void; onFinished: (reason: 'done' | 'stopped') => void;
  /** One item inside one-button practice: no count is shown (it does not say what kind of item this is), and no "queue cleared" screen. */
  single?: boolean;
  /**
   * The review part of the day, which runs on its clock: no count of what is due beside it. A
   * count of hundreds said nothing the clock does not and pushed the part's name out of the bar
   * (owner's flag of 10 December, ADR-084).
   */
  uncounted?: boolean;
  /**
   * The review part of the day as a fixed few (ADR-085): `due` is already the day's pick, in
   * its order; the bar shows "2 of 5" as dots, and the part ends when the last is answered.
   */
  counted?: boolean;
}) {
  const pool = usePool();
  const book = useOpeningBook();
  const repertoire = useStoredRepertoire();
  const prefs = useOpeningPrefs();
  const games = useGames();
  // Snapshot at start: items answered now get a new due date and must not re-enter this run.
  // Own-game positions first: review minutes are few and that is where the rating is lost.
  // A position from his own games is asked in the form it was last answered in (see src/schedule/position.ts).
  const queue = useRef((counted ? due : reviewOrder(due)).map((d) => d.ask ?? d.itemId));
  const held = useRef<{ id: string; own: OwnReview | null } | null>(null);
  const [i, setI] = useState(0);
  const leftNow = queue.current.length - i;
  useRunNote(single || uncounted || counted || leftNow <= 0 ? null : `${leftNow} left`);
  useRunProgress(counted ? Math.min(i, queue.current.length) : null, counted ? queue.current.length : null);
  if (!pool) return <p className="muted">Loading positions</p>;

  const advance = () => {
    if (stop) return onFinished('stopped');
    if ((single || counted) && i + 1 >= queue.current.length) return onFinished('done');
    setI((x) => x + 1);
  };
  const itemId = queue.current[i];
  // One exercise at a time, keyed by what it is; anything without a key is a notice in its place.
  const body = (): ReactElement => {
    if (itemId === undefined) {
      return (
        <div className="empty" data-testid="review-empty">
          <p>{queue.current.length === 0 ? 'Nothing is due for review.' : 'Nothing more is due.'}</p>
          <div className="actions"><button className="primary" onClick={() => onFinished('done')}>Continue</button></div>
        </div>
      );
    }
    // What is not on the device any more is passed over without a word (see GoneItem). The
    // inner key makes each such item its own; the outer element has none, so it is not kept
    // as "the last position".
    const gone = <div><GoneItem key={itemId} itemId={itemId} onNext={advance} /></div>;
    if (itemId.startsWith('lichess:')) {
      const puzzle = pool.byId.get(itemId.slice(8));
      if (!puzzle) return gone;
      return (
        <PuzzlePlayer key={itemId} puzzle={puzzle} context="review" conceptId={null} sessionId={sessionId} packVersion={pool.version}
          allowHints={false} onRecorded={onAttempt} onNext={advance} />
      );
    }
    if (positionOf(itemId)) {
      // A position from his own games, in the form it was last answered in, or as "Your move"
      // when that form is no longer to be had (see src/games/reviewItem.ts).
      if (!games) return <p className="muted">Loading your games</p>;
      // Looked up once per queue position and kept: the games table changes while games are
      // analysed, and a question on screen must not turn into another one mid-answer.
      if (held.current?.id !== itemId) held.current = { id: itemId, own: ownGameReview(games, itemId) };
      const own = held.current.own;
      if (!own) return gone;
      if (own.kind === 'sense') return <SenseDrill key={itemId} item={own.item} sessionId={sessionId} context="review" onDone={advance} />;
      if (own.kind === 'game') return <OwnGameDrill key={itemId} drill={own.drill} sessionId={sessionId} onDone={advance} />;
      return <OwnMoveDrill key={itemId} item={own.item} sessionId={sessionId} context="review" onRecorded={onAttempt} onDone={advance} />;
    }
    if (isPlayoutId(itemId)) {
      // A run from his own game that stopped: it comes back starting a move earlier (ADR-086).
      if (!games) return <p className="muted">Loading your games</p>;
      return <PlayoutReview key={itemId} itemId={itemId} games={games} sessionId={sessionId} onRecorded={onAttempt} onDone={advance} onGone={() => gone} />;
    }
    if (isOrunId(itemId)) {
      // An opening run that went wrong: the other side replays its moves up to the error (ADR-087).
      if (!games || !repertoire || book === undefined) return <p className="muted">Loading your repertoire</p>;
      return <OpeningRunReview key={itemId} itemId={itemId} games={games} book={book} band={prefs.band} entries={repertoire} sessionId={sessionId} onRecorded={onAttempt} onDone={advance} onGone={() => gone} />;
    }
    if (itemId.startsWith('kpk:')) {
      const [, goal, ...rest] = itemId.split(':');
      return <KpkDrill key={itemId} start={rest.join(':')} goal={goal as KpkGoal} sessionId={sessionId} context="review" onDone={advance} />;
    }
    if (itemId.startsWith('opening:')) {
      // Not known to be gone until the repertoire has been read.
      if (!repertoire) return <p className="muted">Loading your repertoire</p>;
      const entry = repertoire.find((e) => drillId(e) === itemId);
      if (!entry) return gone;
      return <OpeningDrill key={itemId} entry={entry} book={book} band={prefs.band} sessionId={sessionId} onDone={advance} />;
    }
    const [, lessonId, stepNo] = itemId.split(':');
    const printed = lessonId ? LESSON_BY_ID.get(lessonId) : undefined;
    // The text after the move in modern notation, as in the lesson (owner, 2026-11-20).
    const lesson = printed ? modernLesson(printed).lesson : undefined;
    const step = lesson?.steps[Number(stepNo) - 1];
    if (!lesson || !step || step.type !== 'try') return gone;
    return (
      <section className="lesson-review" key={itemId}>
        <Ask title={CONCEPT_BY_ID.get(lesson.conceptId)?.title ?? lesson.title} />
        <LessonTry lesson={lesson} stepIndex={Number(stepNo) - 1} step={step} hideBefore sessionId={sessionId} context="review" onDone={advance} />
      </section>
    );
  };
  return <KeepLast>{body()}</KeepLast>;
}

/**
 * A due item whose content is not on this device any more: a puzzle left out of a newer pack,
 * a repertoire move since replaced, a lesson step since re-cut, a game that is not stored.
 * It used to be announced ("This review position is no longer in the installed content
 * pack") and left due, so it was announced again in every review after that (owner report,
 * 2026-11-17). There is nothing for the learner to do about it, so nothing is said: the item
 * is taken out of the queue ('gone'), its attempts stay in the log, and the run goes on. An
 * answer recorded for it later, should its content return, puts it back.
 */
function GoneItem({ itemId, onNext }: { itemId: string; onNext: () => void }) {
  const db = useDb();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void db.reviewStates.update(reviewKey(itemId), { retired: 'gone' }).catch(() => 0).then(onNext);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <p className="muted" data-testid="review-gone">Loading</p>;
}
