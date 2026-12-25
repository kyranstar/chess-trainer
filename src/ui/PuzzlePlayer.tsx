import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { applyUci, fenAfter, fenOf, positionFromFen, sameMove, sanOf } from '../chess/rules';
import { type Candidate, mergeLines } from '../chess/line';
import { THEMES } from '../content';
import { recordAttempt } from '../db/db';
import type { Attempt, AttemptContext, Outcome } from '../db/types';
import { expectedMove, hintSquare, type PuzzleRun, remainingLine, startRun, submitMove, wrongMoveFor } from '../puzzles/run';
import type { Puzzle } from '../puzzles/types';
import type { MaiaKind } from '../puzzles/maia';
import { useDb, useFocusMode } from '../app/store';
import { Board } from './Board';
import { bestLineFor } from '../engine/interactive';
import { lineSan } from '../games/analyse';
import { useArmed, useScreenChange } from '../app/tapGuard';
import { evalText } from '../engine/uci';
import { useOtherMovesAhead, useResultLines, useSearchedBest } from './Lines';
import { Ask, ResultTitle, useFlaggable, useItem } from './Stage';
import { StepByStep } from './Steps';

export interface PuzzlePlayerProps {
  puzzle: Puzzle;
  context: AttemptContext;
  conceptId: string | null;
  sessionId: string | null;
  packVersion: string;
  allowHints: boolean;
  /** "Try a move" before an answer: after this long. Left out, it follows the hints (30 seconds where they are allowed, never where they are not). */
  stepsAfterMs?: number;
  /**
   * How this attempt stands, when that has to be known before answering (a repeat that does
   * not count). Never what the position is about: that is said after the answer (ADR-054).
   */
  heading?: string;
  /**
   * The topic's task line, right after its lesson (ADR-083): said before the move ("Find the
   * fork."), and the answer kept as named, out of the level and the topic's evidence.
   */
  task?: string;
  onRecorded?: (a: Attempt) => void;
  onNext: () => void;
  nextLabel?: string;
  /** Asked as a Maia puzzle (ADR-113): kept on the attempt. */
  maia?: MaiaKind;
  /** Shown under the verdict once the position is solved or its answer shown (ADR-113: the Maia curve). */
  after?: ReactNode;
}

type Phase = 'setup' | 'solving' | 'solved' | 'revealed';
/** How long the position stands before the opponent's move is played into it: long enough to take the position in. */
const SETUP_MS = 700;
/** How long a position stands before "Try a move" is offered (ADR-071): the owner's misses were the positions he sat on, not the ones he rushed. */
export const STEPS_AFTER_MS = 30_000;
/** In the mix, where no hint is given: only once a position has stood a full minute (the owner, asked whether to offer it there: "maybe sometimes"; ADR-072). */
export const STEPS_AFTER_MS_MIX = 60_000;
/** The beat between a right move and the opponent's answer to it. */
const ANSWER_MS = 550;

export function PuzzlePlayer(props: PuzzlePlayerProps) {
  const { puzzle, allowHints } = props;
  const stepsWait = props.stepsAfterMs ?? (allowHints ? STEPS_AFTER_MS : null);
  const db = useDb();
  useFocusMode();
  const stage = useItem(props.onNext);
  const initial = useMemo(() => startRun(puzzle), [puzzle]);
  const [run, setRun] = useState<PuzzleRun>(initial);
  const [phase, setPhase] = useState<Phase>('setup');
  const [lastMove, setLastMove] = useState<string | null>(null);
  const [marks, setMarks] = useState<string[]>([]);
  const [resetKey, setResetKey] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [wrongSan, setWrongSan] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  /** The engine's answer to the learner's wrong move: evidence about this position, played on the board as soon as it is known. */
  const [reply, setReply] = useState<{ after: string; from: string; uci: string; state: 'loading' | 'none' | 'shown'; line?: string; pv?: string[]; wp?: number } | null>(null);
  /** Playing the position again after seeing the solution: practice, never recorded a second time. */
  const [replaying, setReplaying] = useState(false);
  // "Try a move" (ADR-071): offered once the position has stood a while, and after a miss.
  const [longHere, setLongHere] = useState(false);
  const [stepsOn, setStepsOn] = useState(false);
  const [stepsUsed, setStepsUsed] = useState(false);
  /** How the steps' questions were answered, kept with the attempt. */
  const stepTags = useRef<string[]>([]);
  useScreenChange(`${puzzle.id}|${phase}|${wrongSan ?? ''}|${stepsOn}`);
  const armed = useArmed();
  const startedAt = useRef(0);
  const decided = useRef(false);

  // Show the position before the opponent's move briefly, then play the setup move.
  useEffect(() => {
    setRun(initial);
    setPhase('setup');
    setLastMove(null);
    setMarks([]);
    setOutcome(null);
    setWrongSan(null);
    setReply(null);
    setReplaying(false);
    setAboutOpen(false);
    setFlash(null);
    setLongHere(false);
    setStepsOn(false);
    setStepsUsed(false);
    stepTags.current = [];
    decided.current = false;
    const t = setTimeout(() => {
      setLastMove(initial.setupMove);
      setPhase('solving');
      startedAt.current = Date.now();
    }, SETUP_MS);
    const long = stepsWait === null ? undefined : setTimeout(() => setLongHere(true), SETUP_MS + stepsWait);
    startedAt.current = 0;
    return () => { clearTimeout(t); clearTimeout(long); };
  }, [initial]);

  // A position that was shown has been seen: if the learner leaves before answering, record
  // it as skipped so it can never be counted as "unseen" later.
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    return () => {
      if (decided.current || startedAt.current === 0) return;
      decided.current = true;
      const r = runRef.current;
      void recordAttempt(db, {
        sessionId: props.sessionId, context: props.context, exerciseId: `lichess:${puzzle.id}`, exerciseKind: 'puzzle', contentVersion: props.packVersion,
        conceptId: props.conceptId, themes: puzzle.themes, rating: puzzle.rating, ts: Date.now(), elapsedMs: Date.now() - startedAt.current,
        firstMove: null, played: [], mistakes: 0, hints: r.hints, outcome: 'skipped', acceptedAlternative: false,
        ...(props.task ? { named: true as const } : {}),
        ...(props.maia ? { maia: props.maia } : {}),
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzle.id]);

  async function decide(o: Outcome, r: PuzzleRun) {
    if (decided.current) return;
    decided.current = true;
    setOutcome(o);
    const now = Date.now();
    const a = await recordAttempt(db, {
      sessionId: props.sessionId,
      context: props.context,
      exerciseId: `lichess:${puzzle.id}`,
      exerciseKind: 'puzzle',
      contentVersion: props.packVersion,
      conceptId: props.conceptId,
      themes: [...puzzle.themes, ...stepTags.current],
      rating: puzzle.rating,
      ts: now,
      elapsedMs: startedAt.current ? now - startedAt.current : 0,
      firstMove: r.firstMove,
      played: r.played,
      mistakes: r.mistakes,
      hints: r.hints,
      outcome: o,
      acceptedAlternative: r.acceptedAlternative,
      ...(props.task ? { named: true as const } : {}),
        ...(props.maia ? { maia: props.maia } : {}),
    });
    props.onRecorded?.(a);
  }

  function onMove(uci: string) {
    if (phase !== 'solving' || busy) return;
    const before = positionFromFen(run.fen);
    const res = submitMove(run, uci);
    setMarks([]);
    if (res.verdict === 'wrong') {
      // The wrong move stays on the board and the engine's answer to it is played as soon as
      // it is known: what the move leads to is seen, not asked for.
      const asked = { after: positionAfter(run.fen, uci), from: run.fen, uci, state: 'loading' as const };
      setReply(asked);
      setWrongSan(sanOf(before, uci));
      setRun(res.run);
      setFlash(`wrong:${Date.now()}`);
      void showReply(asked);
      void decide(res.run.hints > 0 ? 'assisted' : 'fail', res.run);
      return;
    }
    setWrongSan(null);
    if (res.verdict === 'solved') {
      setRun(res.run);
      setLastMove(uci);
      setPhase('solved');
      setFlash(`right:${Date.now()}`);
      void decide(res.run.hints > 0 ? 'assisted' : res.run.mistakes > 0 ? 'fail' : 'success', res.run);
      return;
    }
    // Correct, with a forced reply: show the learner's move, then the reply.
    setBusy(true);
    const mid = { ...run, fen: positionAfter(run.fen, uci) };
    setRun(mid);
    setLastMove(uci);
    setTimeout(() => {
      setRun(res.run);
      setLastMove(res.reply ?? null);
      setBusy(false);
    }, ANSWER_MS);
  }

  async function showReply(asked: { after: string; from: string; uci: string }) {
    const after = asked.after;
    const best = await bestLineFor(after);
    // The learner may have moved on meanwhile; only fill in the request that is still on screen.
    // What the wrong move leaves the learner with is the other side of what the engine's answer expects.
    setReply((r) => (r && r.after === after ? (best && best.pv.length ? { ...asked, state: 'shown', line: lineSan(after, best.pv), pv: best.pv.slice(0, 9), wp: 100 - best.wp } : { ...asked, state: 'shown' }) : r));
  }

  function hint() {
    if (busy) return;
    const h = hintSquare(run);
    setRun(h.run);
    setMarks([h.square]);
    void decide('assisted', h.run);
  }

  function reveal() {
    if (busy) return;
    void decide(run.hints > 0 ? 'assisted' : 'fail', run);
    setPhase('revealed');
    setMarks([]);
  }

  /** Before any answer: the steps are help, so the position counts as assisted, like a hint. */
  function startSteps() {
    if (busy) return;
    setRun((r) => ({ ...r, hints: r.hints + 1 }));
    setMarks([]);
    stepTags.current = ['steps'];
    setStepsUsed(true);
    setStepsOn(true);
  }

  /** After a miss: the same position, step by step. The miss is recorded already and stays. */
  function stepsAfterMiss() {
    tryAgain();
    setStepsOn(true);
  }

  /** Back to the position as it was asked, after a wrong move and what it led to. */
  function tryAgain() {
    setWrongSan(null);
    setReply(null);
    setResetKey((k) => k + 1);
  }

  /** After the solution has been shown: the same position once more, by hand. */
  function replay() {
    setRun(initial);
    setPhase('solving');
    setLastMove(initial.setupMove);
    setMarks([]);
    setWrongSan(null);
    setReply(null);
    setReplaying(true);
    setResetKey((k) => k + 1);
  }

  async function skip() {
    await decide('skipped', run);
    props.onNext();
  }

  useEffect(() => {
    (window as unknown as { __wrongMove?: () => string }).__wrongMove = () => wrongMoveFor(run);
  }, [run]);

  const solver = initial.solver;
  const done = phase === 'solved' || phase === 'revealed';
  const owesReplay = phase === 'revealed' && !stage.last;
  useFlaggable(done ? { id: `lichess:${puzzle.id}`, kind: 'puzzle' } : null);
  // What is played through on the board (see ./Lines.tsx):
  //   after a wrong move, that move and the engine's answer to it, shown unasked;
  //   once the solution is shown, the solution, beside the wrong move if one was made here;
  //   once solved, the moves just played, so that they can be gone back through.
  //
  // Once the position is answered the moves are compared as everywhere else (ADR-054): the
  // solution as a chip with the engine's number, the wrong move beside it, and under them the
  // engine's other choices with theirs. The numbers come from one search of the position,
  // begun when it appears.
  const wrongHere = !!reply && reply.from === run.fen;
  useOtherMovesAhead(phase === 'setup' ? null : initial.fen);
  const bestHere = useSearchedBest(phase === 'solving' && wrongSan && reply ? reply.from : null);
  const view = useMemo((): { start: string; candidates: Candidate[]; compare: boolean } | null => {
    if (phase === 'solving' && wrongSan && reply) return { start: reply.from, candidates: [{ who: 'you', uci: reply.uci, score: null, pv: reply.pv ?? [] }], compare: false };
    if (phase === 'revealed') {
      const rest = remainingLine(run);
      if (!rest[0]) return null;
      const solution: Candidate = { who: 'best', label: 'Solution', uci: rest[0], score: null, pv: rest.slice(1) };
      return { start: run.fen, candidates: wrongHere ? [{ who: 'you', uci: reply!.uci, score: reply!.wp ?? null, pv: reply!.pv ?? [] }, solution] : [solution], compare: true };
    }
    // Solved: the move he played is the solution, and one chip says both. (A checkmate of his
    // own that was accepted in place of the source's first move stands beside it instead.)
    if (phase === 'solved' && run.played[0] && run.line[1]) return { start: initial.fen, candidates: [{ who: 'you', uci: run.played[0], score: null, pv: run.played.slice(1) }, { who: 'best', label: 'Solution', uci: run.line[1], score: null, pv: run.line.slice(2) }], compare: true };
    return null;
  }, [phase, wrongSan, reply, run, wrongHere, initial.fen]);
  const lines = useMemo(() => (view ? mergeLines(view.start, view.candidates) : []), [view]);
  const shown = useResultLines(view && lines.length ? view.start : null, lines, {
    me: solver, compare: view?.compare, stopThere: phase === 'solving',
    // After a wrong move the engine's one reply is played, and what follows is stepped through by
    // hand. A solution asked for shows its first move, from the position, and waits. Solved: the
    // board stays on the moves he played (his own checkmate, if that was accepted in place of the source's move).
    open: phase === 'solving' ? { kind: 'you', auto: 2 } : phase === 'revealed' ? { kind: 'best', from: 0, auto: 1 } : { kind: 'you', from: 'end' },
    startLast: phase === 'solved' ? initial.setupMove : lastMove,
  });
  const side = solver === 'white' ? 'White' : 'Black';
  const themes = puzzle.themes.filter((t) => THEMES[t]);
  // What the position was about is said only once it is answered: its themes by name under
  // the verdict, and in Lichess's own words when that line is tapped.
  const [aboutOpen, setAboutOpen] = useState(false);
  const about = `${themes.map((t) => THEMES[t]!.name).join(', ') || 'Puzzle'}, rated ${puzzle.rating}`;
  // It may open under the pinned button: it is brought into view once, when it opens.
  const aboutPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (aboutOpen) aboutPanel.current?.scrollIntoView({ block: 'nearest' });
  }, [aboutOpen]);
  const solvedHow = outcome === 'success' ? 'Solved first try.' : replaying ? 'Solved on the second go.' : outcome === 'assisted' ? (stepsUsed ? 'Solved after trying moves.' : 'Solved with a hint.') : 'Solved after a wrong move.';
  const board = shown.board;
  if (stepsOn && phase === 'solving') {
    // The other side's last move and the position it was played in: the setup move at first, later its reply in the line.
    const last = { before: fenAfter(puzzle.fen, run.line.slice(0, run.ply - 1)), uci: run.line[run.ply - 1]! };
    const here = positionFromFen(run.fen);
    return (
      <section className="puzzle" data-testid="puzzle" data-puzzle-id={puzzle.id} data-phase={phase} data-steps="on" data-outcome={outcome ?? ''} data-expected={expectedMove(run)}>
        <StepByStep
          key={run.fen} fen={run.fen} last={last} orientation={solver}
          knownReply={(uci) => (sameMove(here, uci, expectedMove(run)) ? run.line[run.ply + 1] ?? null : null)}
          onCommit={(uci, tags) => { if (!decided.current) stepTags.current = tags; setStepsOn(false); onMove(uci); }}
          onClose={(tags) => { if (!decided.current) stepTags.current = tags; setStepsOn(false); }}
        />
      </section>
    );
  }
  return (
    <section className="puzzle" data-testid="puzzle" data-puzzle-id={puzzle.id} data-rating={puzzle.rating} data-named={props.task ? 'true' : undefined} data-phase={phase} data-outcome={outcome ?? ''} data-expected={phase === 'solving' && !wrongSan ? expectedMove(run) : ''}>
      <Board
        fen={board ? board.fen : phase === 'setup' ? puzzle.fen : run.fen} orientation={solver} movable={phase === 'solving' && !busy && !wrongSan ? solver : done ? board?.turn ?? null : null}
        lastMove={board ? board.lastMove : lastMove} marks={board ? board.marks : marks} arrows={board?.arrows ?? []} line={board?.line ?? null}
        // Once it is solved or shown the board is for trying moves on (see ./Lines.tsx).
        onMove={done ? shown.play : onMove} resetKey={resetKey} flash={flash}
      />

      <div className="say" aria-live="polite">
        {(phase === 'setup' || (phase === 'solving' && !wrongSan)) && (
          props.task
            ? <Ask title={props.task} meta={[`${side} to move.`, outcome === 'assisted' ? 'Hint used.' : replaying ? 'Second go.' : ''].join(' ').trim()} />
            : <Ask title={`${side} to move`} meta={outcome === 'assisted' ? 'Hint used.' : replaying ? 'Second go.' : props.heading ? `${props.heading}.` : undefined} />
        )}
        {phase === 'solving' && wrongSan && (
          <>
            <div className="verdict wrong" data-testid="verdict-wrong">
              <strong>{wrongSan} is not the move.</strong>
              {reply?.state === 'loading' && <p className="muted">Asking the engine what it leads to</p>}
              {reply?.state === 'shown' && !reply.pv && <p data-testid="engine-none">The engine did not answer on this device.</p>}
              {/* The engine's number for the move just tried, and for the best one: how much was missed, not which move it is. */}
              {/* Standing on the move that decides the line, what happened there is said in the number's place: nothing under it moves. */}
              {reply?.wp !== undefined && !shown.note && (
                <p className="wrong-eval" data-testid="wrong-eval" data-score={Math.round(reply.wp)}>
                  {reply.wp <= 0 ? 'Mate against you' : reply.wp >= 100 ? 'Mate for you' : `${evalText(reply.wp)} for you`}{bestHere !== null && bestHere > reply.wp ? `; the best move gives ${bestHere >= 100 ? 'mate' : evalText(bestHere)}` : ''}.
                </p>
              )}
              {shown.note}
            </div>
            {/* The engine's answer to the wrong move: on the board, and here as moves to step through. */}
            <div data-testid={reply?.state === 'shown' && reply.pv ? 'engine-reply' : undefined} data-line={reply?.line ?? ''}>{shown.ribbon}</div>
          </>
        )}
        {phase === 'solved' && (
          <div className="result" data-testid="verdict-solved" data-tone={outcome === 'success' ? 'right' : 'neutral'}>
            <div className="result-head">
              <span className={`grade-mark is-${outcome === 'success' ? 'good' : 'mid'}`} aria-hidden>✓</span>
              <ResultTitle about={about} onAbout={() => setAboutOpen((o) => !o)} open={aboutOpen}><strong>{solvedHow}</strong></ResultTitle>
            </div>
            {run.acceptedAlternative && <p>Your checkmate also counts.</p>}
            {shown.chips}
            {shown.ribbon}
            {shown.note}
            {props.after}
          </div>
        )}
        {phase === 'revealed' && (
          <div className="result" data-testid="verdict-revealed">
            <div className="result-head">
              <ResultTitle about={about} onAbout={() => setAboutOpen((o) => !o)} open={aboutOpen}><strong>Solution</strong></ResultTitle>
            </div>
            {shown.chips}
            {shown.ribbon}
            {shown.note}
            {props.after}
          </div>
        )}
        {/* Opened from the line under the verdict: each theme in Lichess's own words, and the puzzle's source. */}
        {done && aboutOpen && (
          <div className="about-panel" data-testid="about-panel" ref={aboutPanel}>
            {themes.length > 0 && (
              <dl>
                {themes.map((t) => <div key={t}><dt>{THEMES[t]!.name}. </dt><dd>{THEMES[t]!.description}</dd></div>)}
              </dl>
            )}
            <p><a href={`https://lichess.org/training/${puzzle.id}`} target="_blank" rel="noreferrer">Puzzle {puzzle.id} on Lichess</a></p>
          </div>
        )}
      </div>

      {/* After a wrong move the two buttons share one row: the line and what it comes to need the room above them. */}
      <div className={`actions dock${phase === 'solving' && wrongSan ? ' split' : ''}`}>
        {phase === 'solving' && (
          <>
            {allowHints && !wrongSan && <button onClick={hint} disabled={!armed || busy || marks.length > 0}>Show which piece</button>}
            {/* Help with how to look, not with what to play: offered where hints are, once the position has stood a while. */}
            {stepsWait !== null && !wrongSan && !outcome && (longHere || stepsUsed) && <button data-testid="steps-offer" onClick={startSteps} disabled={!armed || busy}>Try a move</button>}
            {(wrongSan || outcome) && <button onClick={reveal} disabled={!armed || busy}>Show the answer</button>}
            {/* A check is a fixed set of positions: skipping one would shrink it. */}
            {!outcome && props.context !== 'check' && <button className="quiet" data-testid="skip" disabled={!armed || busy} onClick={() => void skip()}>Skip</button>}
            {wrongSan && <button data-testid="steps-after" disabled={!armed} onClick={stepsAfterMiss}>Try a move</button>}
            {wrongSan && <button className="primary" data-testid="try-again" disabled={!armed} onClick={tryAgain}>Try again</button>}
          </>
        )}
        {/*
          A solution that was shown is played by hand before the run goes on (owner, 2026-11-17;
          ADR-058): watching it is not finding it. That second go is practice and is never
          recorded, so it is asked for in a check too, where it cannot change the result. Only
          the position gone back to with "Last" has no such debt: its button returns.
        */}
        {owesReplay && <button className="primary" data-testid="replay" disabled={!armed} onClick={replay}>Play it yourself</button>}
        {done && !owesReplay && <button className="primary" data-testid="next" disabled={!armed} onClick={stage.next}>{stage.nextLabel ?? props.nextLabel ?? 'Next'}</button>}
      </div>
    </section>
  );
}

function positionAfter(fen: string, uci: string): string {
  return fenOf(applyUci(positionFromFen(fen), uci));
}
