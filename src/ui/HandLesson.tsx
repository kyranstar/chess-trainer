import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useDb, useFocusMode } from '../app/store';
import { useArmed, useScreenChange } from '../app/tapGuard';
import type { HandStep, Lesson } from '../content/types';
import { attackedTargets } from '../games/motifs';
import { parseSquare } from 'chessops/util';
import { applyUci, fenOf, positionFromFen } from '../chess/rules';
import { getMeta, recordLessonEvent, setMeta } from '../db/db';
import { handAnswer, judgeHand } from '../learn/byHand';
import { type Miss, missOf, wonLine } from '../learn/capture';
import { Board } from './Board';

/**
 * A lesson done on the board (ADR-079): the rules of the game, each learned by making the
 * move. One screen a rule: the rule in a line or two, the board, what to do. Tapping a piece
 * shows where it may go, so the board is what teaches; a move the rules allow but the task
 * did not ask for is put back and said to be legal, never a mistake. Nothing is scored.
 *
 * The same screen carries the first positions to solve (ADR-080): one unprotected piece to
 * take. There the sentence after the move says what it won, and another move is answered on
 * the board, with the piece that takes back, before "Try again" (`learn/capture.ts`). The
 * lesson ends by saying how many positions were solved without help.
 */
export function HandLesson({ lesson, onFinished, onExit, showExit = true, steps: given, progressKey, record = true, frame, lastExtra }: {
  lesson: Lesson; onFinished: () => void; onExit: () => void; showExit?: boolean;
  /** Guided positions of the topic loop (ADR-083) in place of `lesson.byHand`. */
  steps?: HandStep[];
  /** Where the position reached is kept, when it is not the lesson's own key. */
  progressKey?: string;
  /** False when the lesson around these steps records its own start and end. */
  record?: boolean;
  /** The steps are a part of a longer lesson: where they stand in its bar, and what goes beside "Leave". */
  frame?: { offset: number; total: number; extra?: ReactNode };
  /** Shown under the last step once it is done. */
  lastExtra?: ReactNode;
}) {
  const db = useDb();
  useFocusMode();
  const steps = given ?? lesson.byHand!;
  const key = progressKey ?? `lessonProgress:${lesson.id}@${lesson.revision}`;
  /** Guided: arrows from the moved piece to what it still attacks once the reply is on the board. */
  const [arrows, setArrows] = useState<{ uci: string; who: 'best' }[]>([]);
  const replyTimer = useRef<number | null>(null);
  useEffect(() => () => { if (replyTimer.current !== null) window.clearTimeout(replyTimer.current); }, []);
  const [index, setIndex] = useState<number | null>(null);
  /** The position after the asked move, once it is made. */
  const [done, setDone] = useState<{ fen: string; move: string } | null>(null);
  const [other, setOther] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  /** In a position to solve: what another move led to, shown until "Try again". */
  const [miss, setMiss] = useState<Miss | null>(null);
  /** The steps that were not solved alone: a miss first, or "Show me". */
  const [helped, setHelped] = useState<number[]>([]);
  const [summary, setSummary] = useState(false);
  const solving = steps.some((s) => s.capture);
  const helpKey = `${key}:helped`;

  useEffect(() => {
    let live = true;
    void (async () => {
      const saved = (await getMeta<number>(db, key)) ?? 0;
      const help = saved === 0 ? [] : (await getMeta<number[]>(db, helpKey)) ?? [];
      if (!live) return;
      setHelped(help);
      setIndex(Math.min(saved, steps.length - 1));
      if (saved === 0 && record) await recordLessonEvent(db, { conceptId: lesson.conceptId, lessonId: lesson.id, url: null, type: 'local-started', ts: Date.now() });
    })();
    return () => { live = false; };
  }, [db, key, helpKey, lesson, steps.length, record]);

  useScreenChange(`${lesson.id}|${index}|${done !== null}|${miss !== null}|${summary}`);
  const armed = useArmed();
  if (index === null) return <p className="muted">Loading lesson</p>;
  const step = steps[index]!;

  function show(at: number) {
    setIndex(at);
    setDone(null);
    setOther(false);
    setMiss(null);
    setArrows([]);
    if (replyTimer.current !== null) window.clearTimeout(replyTimer.current);
    setResetKey((k) => k + 1);
    window.scrollTo(0, 0);
  }
  async function advance() {
    if (index === null) return;
    if (index + 1 >= steps.length) {
      if (record) await recordLessonEvent(db, { conceptId: lesson.conceptId, lessonId: lesson.id, url: null, type: 'local-completed', ts: Date.now() });
      await setMeta(db, key, 0);
      if (solving) return setSummary(true);
      onFinished();
      return;
    }
    await setMeta(db, key, index + 1);
    show(index + 1);
  }
  function needHelp() {
    if (index === null || helped.includes(index)) return;
    const next = [...helped, index];
    setHelped(next);
    void setMeta(db, helpKey, next);
  }
  function play(uci: string) {
    if (done || miss) return;
    const verdict = judgeHand(step, uci);
    if (verdict.kind === 'done') {
      setDone({ fen: verdict.fen, move: uci });
      setOther(false);
      setFlash(`right:${Date.now()}`);
      const reply = step.reply;
      if (reply) {
        // The other side answers (ADR-083), then what the moved piece still attacks is pointed at; no sentence.
        replyTimer.current = window.setTimeout(() => {
          replyTimer.current = null;
          try {
            const pos = applyUci(positionFromFen(verdict.fen), reply);
            const fen = fenOf(pos);
            const from = uci.slice(2, 4);
            setDone({ fen, move: reply });
            // Only from the piece that forked, if it still stands there (the reply took nothing of it).
            const mine = pos.board.get(parseSquare(from)!)?.color === (step.fen.split(' ')[1] === 'w' ? 'white' : 'black');
            setArrows(mine ? attackedTargets(fen, from).map((to) => ({ uci: `${from}${to}`, who: 'best' as const })) : []);
          } catch {
            // A reply that cannot be played leaves the position after the move.
          }
        }, 400);
      }
      return;
    }
    if (verdict.kind === 'other' && step.capture) {
      needHelp();
      return setMiss(missOf(step.fen, uci));
    }
    setOther(verdict.kind === 'other');
    setResetKey((k) => k + 1);
  }
  function again() {
    setMiss(null);
    setResetKey((k) => k + 1);
  }

  if (summary) {
    const alone = steps.length - helped.length;
    return (
      <article className="lesson is-hand" data-testid="hand-summary" data-alone={alone} data-helped={helped.length}>
        <h2 className="lesson-title">{lesson.title}</h2>
        <div className="hand-count">
          <p className="is-alone"><b>{alone}</b> solved without help</p>
          <p><b>{helped.length}</b> solved with help</p>
        </div>
        <div className="actions dock">
          <button className="primary" data-testid="lesson-next" disabled={!armed} onClick={onFinished}>Continue</button>
        </div>
      </article>
    );
  }

  return (
    <article className="lesson is-hand" data-testid="hand-lesson" data-step={index + 1} data-steps={steps.length} data-done={done !== null} data-miss={miss !== null} data-answer={done ? '' : handAnswer(step)} data-puzzle={step.puzzle ?? ''}>
      <header>
        <div className="lesson-bar">
          <progress value={(frame?.offset ?? 0) + index + 1} max={frame?.total ?? steps.length} aria-label={`Part ${(frame?.offset ?? 0) + index + 1} of ${frame?.total ?? steps.length}`} />
          {frame?.extra}
          {showExit && <button className="quiet" data-testid="lesson-exit" onClick={onExit}>Leave</button>}
        </div>
        {index === 0 && !frame && <h2 className="lesson-title">{lesson.title}</h2>}
      </header>
      <div className="hand-say">{step.say.map((p, i) => <p key={i}>{p}</p>)}</div>
      <div className="lesson-board">
        <Board
          fen={done ? done.fen : miss ? miss.fen : step.fen}
          orientation={step.orientation}
          movable={done || miss ? null : step.orientation}
          lastMove={done ? done.move : miss ? miss.reply : step.lastMove ?? null}
          line={miss?.reply ? 'other' : null}
          marks={done || miss ? undefined : step.marks}
          rings={done || miss ? undefined : step.rings?.map((square) => ({ square }))}
          arrows={done ? arrows : undefined}
          onMove={play}
          resetKey={resetKey}
          flash={flash}
        />
      </div>
      <div aria-live="polite" className="hand-ask">
        {done
          ? <p className="hand-done" data-testid="hand-done">{step.capture ? wonLine(step.fen, done.move) : step.pattern ? '' : step.after ?? 'Done.'}</p>
          : miss
            ? <p className="prompt" data-testid="hand-miss">{miss.text}</p>
            : <p className="prompt" data-testid="hand-task">{step.pattern ? `${step.fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move. ` : ''}{step.task}</p>}
        {other && !done && <p className="muted" data-testid="hand-other">Not the move asked for.</p>}
        {done && index + 1 >= steps.length && lastExtra}
      </div>
      <div className="actions dock split">
        {index > 0 && <button data-testid="lesson-back" onClick={() => { void setMeta(db, key, index - 1); show(index - 1); }}>Back</button>}
        {done
          ? <button className="primary" data-testid="lesson-next" disabled={!armed} onClick={() => void advance()}>Continue</button>
          : miss
            ? <button className="primary" data-testid="hand-again" disabled={!armed} onClick={again}>Try again</button>
            : <button className="quiet" data-testid="hand-show" disabled={!armed} onClick={() => { if (step.capture) needHelp(); play(handAnswer(step)); }}>Show me</button>}
      </div>
    </article>
  );
}
