import { useEffect, useMemo, useRef, useState } from 'react';
import { useDb, useFocusMode } from '../app/store';
import { useArmed, useScreenChange } from '../app/tapGuard';
import { fenAfter, isLegalUci, positionFromFen, sameMove, sanOf } from '../chess/rules';
import { recordAttempt } from '../db/db';
import type { Attempt, AttemptContext } from '../db/types';
import { lineAt, mergeLines } from '../chess/line';
import { bestLineFor } from '../engine/interactive';
import { DEVICE_NODES } from '../games/analyse';
import { freeTag, GRADE_MARK, gradeHeadline, gradeMove, isPunishingReply, type MoveGrade, type MoveItem, movePicture, type MovePicture, type MoveRating, outcomeOfGrade, reallyLoose } from '../games/ownmove';
import { ANNOUNCE_MS, beginRun, CLOCK_SERIES, clockFace, clockFor, clockRun, lowAt, runStep, spendClock, TIMED_SECONDS } from '../schedule/pace';
import { Board } from './Board';
import { useOtherMovesAhead, useResultLines } from './Lines';
import { Ask, gameRef, KeepLast, ResultTitle, useFlaggable, useItem } from './Stage';
import { StepByStep } from './Steps';

/** 'ready': a timed position, still covered while it is announced; the clock has not started. */
type Phase = 'ready' | 'move' | 'predict' | 'checking' | 'done';
/** How long an untimed position stands before "Try a move" is offered (as on a puzzle, ADR-071). */
const STEPS_AFTER_MS = 30_000;
/** Both searches behind a rating use the same budget as the game analysis on this device. */
const RATE_NODES = DEVICE_NODES;
const MIN_SHOWN_MS = 1000;

/**
 * "Your move": play your own move in a position from one of your games, then the reply you
 * had to reckon with. The result is the move's rating in a word and three moves side by side
 * on the board: yours, the one you played in the game, and the engine's first choice, each
 * with what follows it (see ./Lines.tsx). See src/games/ownmove.ts for what is scored.
 */
export function OwnMoveDrill({ item, sessionId, context, pace = 0, bank = null, onRecorded, onDone }: {
  item: MoveItem; sessionId: string | null; context: AttemptContext; onRecorded?: (a: Attempt) => void; onDone: () => void;
  /** Seconds allowed for choosing the move (see src/schedule/pace.ts); 0 = no clock. In a run, what is left on the run's clock. */
  pace?: number;
  /** The position's place in a run of positions on one clock (ADR-073); the clock may already have run out. */
  bank?: { index: number; of: number; total: number } | null;
}) {
  // On a clock: one of its own, or its share of a run's (which can stand at nothing).
  const timed = pace > 0 || !!bank;
  const full = bank ? bank.total : pace;
  const db = useDb();
  useFocusMode();
  const stage = useItem(onDone);
  const [phase, setPhase] = useState<Phase>(timed ? 'ready' : 'move');
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const [fen, setFen] = useState(item.fen);
  const [lastMove, setLastMove] = useState<string | null>(null);
  const [mine, setMine] = useState<{ uci: string; san: string } | null>(null);
  const [facts, setFacts] = useState<MovePicture | null>(null);
  // The clock runs only while the move is being chosen, and only while the app is on screen.
  const [retrying, setRetrying] = useState(false);
  const [left, setLeft] = useState(pace);
  const timedOut = useRef(false);
  // "Try a move" (ADR-081): offered on an untimed position that has
  // stood a while. An answer given after it
  // is practice: it carries the tags and is in none of the counts of first looks.
  const [longHere, setLongHere] = useState(false);
  const [stepsOn, setStepsOn] = useState(false);
  const stepTags = useRef<string[]>([]);
  const takenBack = useRef(0);
  const decisionMs = useRef(0);
  // Time already spent on the move before it was taken back (owner's flag of 12 December: a
  // misplaced move could not be undone). It keeps counting from there: a take-back is not a new clock.
  const spentBefore = useRef(0);
  const replyMs = useRef<number | null>(null);
  // Time is measured, not counted in ticks: the milliseconds the app has been on screen in
  // this phase. A slow tick cannot give extra time, and time in the background is not counted.
  const visibleMs = useRef(0);
  const activeRef = useRef(stage.active);
  activeRef.current = stage.active;
  const lastTick = useRef(performance.now());
  useEffect(() => {
    visibleMs.current = 0;
    lastTick.current = performance.now();
    if (phase !== 'ready' && phase !== 'move' && phase !== 'predict') return;
    const t = setInterval(() => {
      const now = performance.now();
      // Time spent looking back at the last position is not time spent on this one.
      if (document.visibilityState === 'visible' && activeRef.current) visibleMs.current += now - lastTick.current;
      lastTick.current = now;
      // The announcement over, the board appears and the clock starts from nought.
      if (phase === 'ready' && visibleMs.current >= ANNOUNCE_MS) setPhase('move');
      if (phase === 'move' && !timed && !retrying && visibleMs.current >= STEPS_AFTER_MS) setLongHere(true);
      if (phase === 'move' && timed && !retrying) {
        const remaining = Math.max(0, pace - (spentBefore.current + visibleMs.current) / 1000);
        if (remaining === 0) timedOut.current = true;
        setLeft(remaining);
      }
    }, phase === 'ready' ? 50 : 250);
    return () => clearInterval(t);
  }, [pace, timed, phase, retrying]);
  const elapsedInPhase = () => Math.round(visibleMs.current + (document.visibilityState === 'visible' ? performance.now() - lastTick.current : 0));
  const [named, setNamed] = useState<{ uci: string; san: string } | null>(null);
  const [result, setResult] = useState<{
    verdict: MoveGrade; wp: number | null; pv: string[]; captureCost: number | null;
    best: { uci: string; wp: number; pv: string[] } | null; game: { wp: number | null; pv: string[] | null };
  } | null>(null);
  // The engine's first choice for the position is searched for while the learner thinks, and
  // after it the reply to the move he played in the game, so that all three are there to compare.
  const bestSearch = useRef<ReturnType<typeof bestLineFor> | null>(null);
  bestSearch.current ??= bestLineFor(item.fen, RATE_NODES);
  const gameSearch = useRef<ReturnType<typeof bestLineFor> | null>(null);
  gameSearch.current ??= (() => {
    try {
      const after = fenAfter(item.fen, [item.played]);
      return positionFromFen(after).isEnd() ? Promise.resolve(null) : bestLineFor(after, RATE_NODES);
    } catch {
      return Promise.resolve(null);
    }
  })();
  // And after those the engine's other choices in the position, shown under the three (ADR-054).
  useOtherMovesAhead(item.fen);
  // A second try after seeing the facts is practice, not a result: it is never recorded.
  const recorded = useRef(false);
  useScreenChange(`${item.id}|${phase}|${stepsOn}`);
  const armed = useArmed();
  const me = item.color === 'white' ? 'White' : 'Black';
  const opponent = item.color === 'white' ? 'black' : 'white';

  // A position that was shown has been seen, answered or not. That is written down while it
  // is still on screen (not on leaving: a reload or a closed app never gets that far), so the
  // position can never come back later as a first look. The answer replaces this row.
  const exposure = useRef<Promise<Attempt> | null>(null);
  // While a timed position is being announced it is covered: nothing has been shown yet.
  const covered = phase === 'ready';
  useEffect(() => {
    if (covered) return;
    const t = setTimeout(() => {
      if (recorded.current || exposure.current) return;
      exposure.current = recordAttempt(db, {
        sessionId, context, exerciseId: item.id, exerciseKind: 'own-move', contentVersion: 'own-move-v3', conceptId: 'safety.threat-scan', themes: ['own-move', 'left'],
        rating: null, ts: Date.now(), elapsedMs: MIN_SHOWN_MS, firstMove: null, played: [], mistakes: 0, hints: 0, outcome: 'skipped', acceptedAlternative: false,
      });
    }, MIN_SHOWN_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, covered]);
  // What the flag costs (see clockRun): the run of timed moves that were sound and in time,
  // as it stood before this position. Said on the announcement, and after the answer.
  const runBefore = useRef(0);
  const [run, setRun] = useState<number | null>(null);
  const [runNote, setRunNote] = useState<string | null>(null);
  useEffect(() => {
    if (!timed) return;
    let live = true;
    void db.attempts.where('conceptId').equals('safety.threat-scan').toArray().then((xs) => {
      if (!live || recorded.current) return;
      runBefore.current = clockRun(xs);
      setRun(runBefore.current);
    });
    return () => {
      live = false;
    };
  }, [db, timed, item.id]);
  // A position that was shown before and left without an answer is asked again (ADR-060):
  // its answer is not a first look, and says so.
  const shownBefore = useRef(false);
  useEffect(() => {
    const since = Date.now();
    void db.attempts.where('exerciseId').equals(item.id).toArray().then((xs) => {
      if (xs.some((a) => a.ts < since && a.themes.includes('left'))) shownBefore.current = true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);
  // Hiding the page stops the clock but not the thinking: such an answer is practice and is
  // kept out of the timed comparison.
  const interrupted = useRef(false);
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState !== 'visible' && phaseRef.current === 'move' && !recorded.current) interrupted.current = true;
    };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  }, []);

  async function conclude(f: MovePicture, my: { uci: string; san: string }, reply: { uci: string; san: string } | null) {
    setPhase('checking');
    const start = positionFromFen(item.fen);
    const end = positionFromFen(f.afterFen);
    // Two searches at the same budget: the position itself (begun when it appeared, so it is
    // usually ready) and the position after his move.
    // A third when something of his can be taken afterwards: what that capture is worth to the
    // opponent, so that "can be taken" is not left standing beside a piece that is not really hanging.
    const captureUci = f.mateInOne ? null : f.captures.map((c) => (isLegalUci(end, c) ? c : isLegalUci(end, `${c}q`) ? `${c}q` : null)).find((c): c is string => !!c) ?? null;
    // His move is the one from the game as often as not: that search is already running.
    const asInGame = sameMove(start, my.uci, item.played);
    const [best, line, afterCapture, afterGame] = await Promise.all([
      bestSearch.current,
      end.isEnd() ? Promise.resolve(null) : asInGame ? gameSearch.current : bestLineFor(f.afterFen, RATE_NODES),
      captureUci && f.loose.length ? bestLineFor(lineAt(f.afterFen, [captureUci], 1).fen, RATE_NODES) : Promise.resolve(null),
      gameSearch.current,
    ]);
    // Points of expected score the capture gives up for the opponent against his best reply.
    const captureCost = line && afterCapture ? Math.round(line.wp - (100 - afterCapture.wp)) : null;
    let rating: MoveRating | null = null;
    let myWp: number | null = null;
    const bestUci = best?.pv[0];
    if (best && bestUci) {
      myWp = end.isCheckmate() ? 100 : end.isEnd() ? 50 : line ? 100 - line.wp : null;
      const isBest = sameMove(start, my.uci, bestUci);
      rating = isBest ? { loss: 0, isBest } : myWp === null ? null : { loss: Math.max(0, best.wp - myWp), isBest };
    }
    const grade = gradeMove(f, rating, my.uci);
    const verdict = grade;
    setResult({
      captureCost, verdict, wp: myWp,
      // With no answer from the engine a mate in one that the move allows is still known, and shown.
      pv: line?.pv.length ? line.pv.slice(0, 10) : f.mateInOne ? [f.mateInOne.uci] : [],
      best: best && bestUci ? { uci: bestUci, wp: best.wp, pv: best.pv.slice(1, 11) } : null,
      game: { wp: afterGame ? 100 - afterGame.wp : null, pv: afterGame ? afterGame.pv.slice(0, 10) : null },
    });
    setPhase('done');
    if (recorded.current) return;
    recorded.current = true;
    const step = timed && !interrupted.current && !shownBefore.current ? runStep(verdict, timedOut.current) : 'neither';
    setRunNote(step === 'adds' ? `Streak ${runBefore.current + 1}` : step === 'ends' && runBefore.current > 0 ? `Streak of ${runBefore.current} ended` : null);
    const what = f.mateInOne ? 'mate' : f.loose.length ? 'loose' : 'none';
    const sawIt = !reply ? 'no-reply-named' : isPunishingReply(f, reply.uci) ? 'named-it' : 'named-another';
    // The answer takes the place of the "shown" row written while the position was on screen.
    if (exposure.current) await db.attempts.delete((await exposure.current).uuid);
    const a = await recordAttempt(db, {
      sessionId, context, exerciseId: item.id, exerciseKind: 'own-move', contentVersion: 'own-move-v3', conceptId: 'safety.threat-scan',
      themes: [
        'own-move', verdict, what, sawIt, `pace:${full}`, `clock:${CLOCK_SERIES}`,
        ...(bank ? [`bank:${bank.index}/${bank.of}`] : []),
        ...stepTags.current,
        ...(timedOut.current ? ['late'] : []),
        ...(interrupted.current ? ['interrupted'] : []),
        ...(takenBack.current ? [`taken-back:${takenBack.current}`] : []),
        ...(shownBefore.current ? ['shown-before'] : []),
        ...(replyMs.current !== null ? [`reply-ms:${replyMs.current}`] : []),
        ...[freeTag(f, my.uci, bestUci ?? null)].filter((t): t is NonNullable<typeof t> => !!t),
        ...(f.threatsBefore.length ? [f.dealtWith.length === f.threatsBefore.length ? 'threat-met' : 'threat-left'] : []),
      ],
      rating: null, ts: Date.now(), elapsedMs: decisionMs.current, firstMove: my.uci, played: reply ? [my.uci, reply.uci] : [my.uci], mistakes: outcomeOfGrade(grade) === 'fail' ? 1 : 0, hints: 0,
      // Running over the allowance does not change the rating; it is stored beside it ('late').
      outcome: outcomeOfGrade(grade), acceptedAlternative: false,
    });
    onRecorded?.(a);
  }

  /** `seen`: the reply has been shown already ("Try a move"), so it is not asked for. */
  function onMove(uci: string, seen = false) {
    if (phase === 'move') {
      const my = { uci, san: sanOf(positionFromFen(item.fen), uci) };
      const f = movePicture(item.fen, uci);
      const now = spentBefore.current + elapsedInPhase();
      // In a run the time this move took is gone from the clock the next positions share (after a take-back, only what is new).
      if (bank && !retrying) spendClock((now - decisionMs.current) / 1000);
      decisionMs.current = now;
      if (timed && !retrying && decisionMs.current > pace * 1000) timedOut.current = true;
      setMine(my);
      setFacts(f);
      setFen(f.afterFen);
      setLastMove(uci);
      // The move is committed at once. If it ended the game there is no reply to name.
      if (seen || positionFromFen(f.afterFen).isEnd()) void conclude(f, my, null);
      else setPhase('predict');
    } else if (phase === 'predict' && facts && mine) {
      replyMs.current = elapsedInPhase();
      const reply = { uci, san: sanOf(positionFromFen(facts.afterFen), uci) };
      setNamed(reply);
      void conclude(facts, mine, reply);
    }
  }

  /** The move just played, taken back before the reply is named: nothing has been rated or recorded yet. */
  function takeBack() {
    if (phase !== 'predict') return;
    spentBefore.current = decisionMs.current;
    takenBack.current += 1;
    setPhase('move');
    setFen(item.fen);
    setLastMove(null);
    setMine(null);
    setFacts(null);
  }

  function retry() {
    setRetrying(true);
    // The streak belongs to the first answer, the one recorded.
    setRunNote(null);
    spentBefore.current = 0;
    setPhase('move');
    setFen(item.fen);
    setLastMove(null);
    setMine(null);
    setFacts(null);
    setNamed(null);
    setResult(null);
  }
  // Whether the engine's own reply is to take what can be taken.
  const engineTakes = !!facts && !!result && !!result.pv[0] && facts.captures.includes(result.pv[0].slice(0, 4));
  // The three moves to compare, once the answer is in: his, the game's, the engine's.
  const lines = useMemo(() => (phase === 'done' && result && mine ? mergeLines(item.fen, [
    { who: 'you', uci: mine.uci, score: result.wp, pv: result.pv },
    { who: 'game', uci: item.played, score: result.game.wp, pv: result.game.pv },
    // A move rated good is within what the engine can tell apart from its own first choice
    // (ADR-060). It was shown beside it as "Also good", often with a lower number than his
    // (owner's flag of 12 December: "why did it show me also good for a move that's worse?
    // just say correct"): a correct move now stands alone, with the game's move if it differs.
    ...(result.best && result.verdict !== 'good' ? [{ who: 'best' as const, uci: result.best.uci, score: result.best.wp, pv: result.best.pv }] : []),
  ]) : []), [phase, result, mine, item.fen, item.played]);
  const shownLines = useResultLines(phase === 'done' && lines.length ? item.fen : null, lines, { me: item.color, compare: true, nodes: RATE_NODES, testid: 'own-move-line', others: result?.verdict !== 'good' });
  const onMine = !!shownLines.selected?.who.includes('you') && shownLines.step === 1;
  // A piece of his that can now be taken is ringed on the board, with a thin arrow from what
  // takes it, while his move stands there: only if it is really hanging (see reallyLoose).
  const loose = result && facts && facts.loose.length > 0 && !facts.mateInOne && reallyLoose({ engineTakes, captureCost: result.captureCost, grade: result.verdict }) ? facts.loose : [];
  const mark = result ? GRADE_MARK[result.verdict] : null;
  const shown = phase === 'done' && shownLines.board
    ? { fen: shownLines.board.fen, last: shownLines.board.lastMove, marks: shownLines.board.marks, arrows: shownLines.board.arrows, line: shownLines.board.line, turn: shownLines.board.turn }
    : { fen, last: lastMove, marks: [] as string[], arrows: [], line: null, turn: null };
  // The engine's reply to his move, to set beside the reply he named.
  const replySan = (() => {
    try {
      return facts && result?.pv[0] ? sanOf(positionFromFen(facts.afterFen), result.pv[0]) : null;
    } catch {
      return null;
    }
  })();
  const them = item.color === 'white' ? 'Black' : 'White';
  const source = gameRef(item.date, item.ply);
  const good = result?.verdict === 'best' || result?.verdict === 'good';
  const bad = result?.verdict === 'mistake' || result?.verdict === 'blunder';
  // The clock, while the move is being chosen: a bar along the board's lower edge and the
  // time beside the question, red for the last seconds and once the flag has fallen.
  useFlaggable(phase === 'done' ? { id: item.id, kind: 'own-move' } : null);
  const clocked = timed && !retrying && phase === 'move';
  const clockState = left === 0 ? 'up' : left <= lowAt(bank ? TIMED_SECONDS : pace) ? 'low' : 'running';
  if (stepsOn && phase === 'move') {
    return (
      <section className="puzzle" data-testid="own-move" data-phase={phase} data-steps="on" data-verdict="" data-fen={fen} data-loose="">
        <StepByStep fen={item.fen} last={item.last ?? null} orientation={item.color} onCommit={(uci, tags) => { if (!recorded.current) stepTags.current = tags; setStepsOn(false); onMove(uci, true); }} onClose={(tags) => { if (!recorded.current) stepTags.current = tags; setStepsOn(false); }} />
      </section>
    );
  }
  return (
    <section className="puzzle" data-testid="own-move" data-phase={phase} data-verdict={result?.verdict ?? ''} data-fen={fen} data-loose={loose.map((l) => l.square).join(' ')}>
      <Board
        fen={shown.fen} orientation={item.color} movable={phase === 'move' ? item.color : phase === 'predict' ? opponent : shown.turn} lastMove={shown.last} marks={shown.marks}
        // Once it is answered the board is for trying moves on (see ./Lines.tsx).
        onMove={phase === 'done' ? shownLines.play : onMove}
        arrows={shown.arrows} line={shown.line}
        rings={onMine ? loose.map((l) => ({ square: l.square, from: l.by.from })) : []}
        badge={onMine && mark && mine ? { square: mine.uci.slice(2, 4), ...mark } : null}
        flash={phase === 'done' && result ? `${good ? 'right' : bad ? 'wrong' : 'none'}:${item.id}:${retrying}` : null}
        cover={phase === 'ready' ? (
          <div className="clock-splash" data-testid="own-move-splash" role="status">
            <span className="clock-splash-word">On the clock</span>
            <span className="clock-splash-time">{clockFace(pace)}</span>
            {bank && <span className="clock-splash-bank" data-testid="own-move-splash-bank">{bank.index === 1 ? `for ${bank.of} positions` : `position ${bank.index} of ${bank.of}`}</span>}
            <span className="clock-splash-run" data-testid="own-move-splash-run">{run ? `Streak ${run}` : '\u00A0'}</span>
          </div>
        ) : null}
        edge={clocked ? <span className={`move-clock-bar is-${clockState}`} aria-hidden><i style={{ width: `${full > 0 ? (100 * left) / full : 0}%` }} /></span> : null}
      />
      <div className="say" aria-live="polite">
        {phase === 'ready' && <Ask title="On the clock" />}
        {phase === 'move' && (
          <Ask
            title={clocked ? <>{me} to move<span className={`move-clock is-${clockState}`} data-testid="own-move-clock" data-left={Math.ceil(left)} data-state={clockState} role="timer" aria-label={bank ? 'Time left for these positions' : 'Time left for this move'}>{clockFace(left)}</span></> : `${me} to move`}
            meta={retrying ? <span data-testid="own-move-retry-note">Second try.</span> : clocked && left === 0 ? <span className="move-clock-fell" data-testid="own-move-flag">Flag fell. The move is still rated.</span> : clocked && bank ? <span data-testid="own-move-bank">Position {bank.index} of {bank.of} on this clock.</span> : undefined}
          />
        )}
        {(phase === 'predict' || phase === 'checking') && (
          <Ask title={`${them}’s reply to ${mine?.san}?`} meta={phase === 'checking' ? 'Checking your move' : 'Play the reply you had to reckon with.'} />
        )}
        {phase === 'done' && result && facts && mine && (
          <div className="result" data-testid="own-move-verdict">
            <p className="result-head">
              {mark && <span className={`grade-mark is-${mark.tone}`} aria-hidden>{mark.text}</span>}
              {/* Where the position is from is said only now, under the rating. */}
              <ResultTitle about={<>{source}.{runNote && <span data-testid="own-move-run"> {runNote}.</span>}{retrying && <span data-testid="own-move-retry-result"> Second try.</span>}</>}><strong data-testid="own-move-grade">{gradeHeadline({ grade: result.verdict, late: timedOut.current ? full : null })}</strong></ResultTitle>
              {!good && <button className="result-side" data-testid="own-move-retry" disabled={!armed} onClick={retry}>Another move</button>}
            </p>
            {shownLines.chips}
            {shownLines.ribbon}
            {shownLines.note}
            {facts.mateInOne && facts.mateUnavoidable && <p>Every move allowed mate in one ({facts.mateInOne.san}).</p>}
            {named && !shownLines.selected && (replySan && sameMove(positionFromFen(facts.afterFen), named.uci, result.pv[0]!)
              ? <p className="muted" data-testid="own-move-named">You named the reply: {named.san}.</p>
              : <p className="muted" data-testid="own-move-named">You expected {named.san}{replySan ? `; the engine plays ${replySan}` : ''}.</p>)}
          </div>
        )}
      </div>
      <div className="actions dock">
        {phase === 'move' && !timed && !retrying && (longHere || stepTags.current.length > 0) && <button data-testid="steps-offer" disabled={!armed} onClick={() => { stepTags.current = ['steps']; setStepsOn(true); }}>Try a move</button>}
        {phase === 'predict' && facts && mine && <button data-testid="own-move-take-back" disabled={!armed} onClick={takeBack}>Take back {mine.san}</button>}
        {phase === 'predict' && facts && mine && <button data-testid="own-move-no-reply" disabled={!armed} onClick={() => void conclude(facts, mine, null)}>No particular reply</button>}
        {phase === 'done' && <button className="primary" data-testid="own-move-next" disabled={!armed} onClick={stage.next}>{stage.nextLabel ?? 'Next'}</button>}
      </div>
    </section>
  );
}

/**
 * "Your move" on its own: first the positions that were shown and left without an answer
 * (`owed`), then those not yet met in any exercise (`fresh`), newest games first, each chosen
 * once and kept. See movesToAsk in src/schedule/position.ts.
 */
export function OwnMoveRun({ items, owed, fresh, pace, onFinished }: {
  items: MoveItem[] | null; owed: MoveItem[]; fresh: MoveItem[];
  /** A clock for every position, for trying one out; 'run' begins a run on one clock with the first position; normally null. */
  pace: number | 'run' | null; onFinished: () => void;
}) {
  const [n, setN] = useState(0);
  const latch = useRef<{ n: number; item: MoveItem; pace: number; bank: { index: number; of: number; total: number } | null } | null>(null);
  const shown = useRef(new Set<string>());
  if (!items) return <p className="muted">Loading your games</p>;
  if (latch.current?.n !== n) {
    // Newest game first; within a game, in the order the positions arose.
    const newestFirst = (xs: MoveItem[]) => xs.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.gameId === b.gameId ? a.ply - b.ply : a.gameId < b.gameId ? -1 : 1));
    const next = [...newestFirst(owed), ...newestFirst(fresh)].find((m) => !shown.current.has(m.id));
    if (next) {
      // A clock given by hand is for trying one out, on every position; otherwise the position's own (see clockFor).
      const grant = pace === null ? clockFor(next.id) : pace === 'run' ? (n === 0 ? beginRun(next.id) : clockFor(next.id)) : { pace, bank: null };
      latch.current = { n, item: next, pace: grant.pace, bank: grant.bank };
      shown.current.add(next.id);
    } else latch.current = null;
  }
  const item = latch.current?.item;
  return (
    <KeepLast>
      {item ? <OwnMoveDrill key={item.id} item={item} sessionId={null} context="practice" pace={latch.current!.pace} bank={latch.current!.bank} onDone={() => setN((x) => x + 1)} /> : (
        <div className="empty" data-testid="own-move-done">
          <p>{items.length === 0 ? 'No positions from your games yet.' : 'No untried positions are left.'}</p>
          <div className="actions"><button className="primary" onClick={onFinished}>Done</button></div>
        </div>
      )}
    </KeepLast>
  );
}
