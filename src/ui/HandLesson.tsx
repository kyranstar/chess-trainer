import { useEffect, useState } from 'react';
import { useDb, useFocusMode } from '../app/store';
import { useArmed, useScreenChange } from '../app/tapGuard';
import { SOURCE_BY_ID } from '../content';
import type { Lesson } from '../content/types';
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
export function HandLesson({ lesson, onFinished, onExit, showExit = true }: { lesson: Lesson; onFinished: () => void; onExit: () => void; showExit?: boolean }) {
  const db = useDb();
  useFocusMode();
  const steps = lesson.byHand!;
  const source = SOURCE_BY_ID.get(lesson.sourceId)!;
  const key = `lessonProgress:${lesson.id}@${lesson.revision}`;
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
      if (saved === 0) await recordLessonEvent(db, { conceptId: lesson.conceptId, lessonId: lesson.id, url: null, type: 'local-started', ts: Date.now() });
    })();
    return () => { live = false; };
  }, [db, key, helpKey, lesson, steps.length]);

  useScreenChange(`${lesson.id}|${index}|${done !== null}|${miss !== null}|${summary}`);
  const armed = useArmed();
  if (index === null) return <p className="muted">Loading lesson</p>;
  const step = steps[index]!;

  function show(at: number) {
    setIndex(at);
    setDone(null);
    setOther(false);
    setMiss(null);
    setResetKey((k) => k + 1);
    window.scrollTo(0, 0);
  }
  async function advance() {
    if (index === null) return;
    if (index + 1 >= steps.length) {
      await recordLessonEvent(db, { conceptId: lesson.conceptId, lessonId: lesson.id, url: null, type: 'local-completed', ts: Date.now() });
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
  const about = lesson.sourceId === 'chess-trainer-rules'
    ? { line: 'The rules of chess, one move at a time', note: 'Written for this app, not taken from a book. It states the rules of the game and nothing else, and every move asked for is checked by the app’s rules of chess. The chapter of a book on the same rules is on this topic’s page in Course.', link: 'The rules in full (FIDE)' }
    : { line: 'Positions from Lichess puzzles', note: 'The positions are from the Lichess puzzle database (CC0), chosen by fixed rules: one piece can be taken and nothing can take back. The sentences were written for this app, not taken from a book, and each is worked out on the position by the app’s rules of chess. A book’s chapter on the same idea is on this topic’s page in Course.', link: 'The Lichess puzzle database' };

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
    <article className="lesson is-hand" data-testid="hand-lesson" data-step={index + 1} data-steps={steps.length} data-done={done !== null} data-miss={miss !== null} data-answer={done ? '' : handAnswer(step)}>
      <header>
        <div className="lesson-bar">
          <progress value={index + 1} max={steps.length} aria-label={`Part ${index + 1} of ${steps.length}`} />
          {showExit && <button className="quiet" data-testid="lesson-exit" onClick={onExit}>Leave</button>}
        </div>
        {index === 0 && (
          <>
            <h2 className="lesson-title">{lesson.title}</h2>
            <div className="attribution">
              <span data-testid="lesson-source">{about.line}</span>
              <details className="source-details" data-testid="lesson-provenance">
                <summary aria-label="About this lesson">ⓘ</summary>
                <p className="note">{about.note} <a href={source.url} target="_blank" rel="noreferrer">{about.link}</a></p>
              </details>
            </div>
          </>
        )}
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
          onMove={play}
          resetKey={resetKey}
          flash={flash}
        />
      </div>
      <div aria-live="polite" className="hand-ask">
        {done
          ? <p className="hand-done" data-testid="hand-done">{step.capture ? wonLine(step.fen, done.move) : step.after ?? 'Done.'}</p>
          : miss
            ? <p className="prompt" data-testid="hand-miss">{miss.text}</p>
            : <p className="prompt" data-testid="hand-task">{step.task}</p>}
        {other && !done && <p className="muted" data-testid="hand-other">A legal move, but not the one asked for.</p>}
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
