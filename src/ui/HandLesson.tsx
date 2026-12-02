import { useEffect, useState } from 'react';
import { useDb, useFocusMode } from '../app/store';
import { useArmed, useScreenChange } from '../app/tapGuard';
import { SOURCE_BY_ID } from '../content';
import type { Lesson } from '../content/types';
import { getMeta, recordLessonEvent, setMeta } from '../db/db';
import { handAnswer, judgeHand } from '../learn/byHand';
import { Board } from './Board';

/**
 * A lesson done on the board (ADR-079): the rules of the game, each learned by making the
 * move. One screen a rule: the rule in a line or two, the board, what to do. Tapping a piece
 * shows where it may go, so the board is what teaches; a move the rules allow but the task
 * did not ask for is put back and said to be legal, never a mistake. Nothing is scored.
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

  useEffect(() => {
    let live = true;
    void (async () => {
      const saved = (await getMeta<number>(db, key)) ?? 0;
      if (!live) return;
      setIndex(Math.min(saved, steps.length - 1));
      if (saved === 0) await recordLessonEvent(db, { conceptId: lesson.conceptId, lessonId: lesson.id, url: null, type: 'local-started', ts: Date.now() });
    })();
    return () => { live = false; };
  }, [db, key, lesson, steps.length]);

  useScreenChange(`${lesson.id}|${index}|${done !== null}`);
  const armed = useArmed();
  if (index === null) return <p className="muted">Loading lesson</p>;
  const step = steps[index]!;

  function show(at: number) {
    setIndex(at);
    setDone(null);
    setOther(false);
    setResetKey((k) => k + 1);
    window.scrollTo(0, 0);
  }
  async function advance() {
    if (index === null) return;
    if (index + 1 >= steps.length) {
      await recordLessonEvent(db, { conceptId: lesson.conceptId, lessonId: lesson.id, url: null, type: 'local-completed', ts: Date.now() });
      await setMeta(db, key, 0);
      onFinished();
      return;
    }
    await setMeta(db, key, index + 1);
    show(index + 1);
  }
  function play(uci: string) {
    if (done) return;
    const verdict = judgeHand(step, uci);
    if (verdict.kind === 'done') {
      setDone({ fen: verdict.fen, move: uci });
      setOther(false);
      setFlash(`right:${Date.now()}`);
      return;
    }
    setOther(verdict.kind === 'other');
    setResetKey((k) => k + 1);
  }

  return (
    <article className="lesson is-hand" data-testid="hand-lesson" data-step={index + 1} data-steps={steps.length} data-done={done !== null} data-answer={done ? '' : handAnswer(step)}>
      <header>
        <div className="lesson-bar">
          <progress value={index + 1} max={steps.length} aria-label={`Part ${index + 1} of ${steps.length}`} />
          {showExit && <button className="quiet" data-testid="lesson-exit" onClick={onExit}>Leave</button>}
        </div>
        {index === 0 && (
          <>
            <h2 className="lesson-title">{lesson.title}</h2>
            <div className="attribution">
              <span data-testid="lesson-source">The rules of chess, one move at a time</span>
              <details className="source-details" data-testid="lesson-provenance">
                <summary aria-label="About this lesson">ⓘ</summary>
                <p className="note">Written for this app, not taken from a book. It states the rules of the game and nothing else, and every move asked for is checked by the app’s rules of chess. The chapter of a book on the same rules is on this topic’s page in Course. <a href={source.url} target="_blank" rel="noreferrer">The rules in full (FIDE)</a></p>
              </details>
            </div>
          </>
        )}
      </header>
      <div className="hand-say">{step.say.map((p, i) => <p key={i}>{p}</p>)}</div>
      <div className="lesson-board">
        <Board fen={done ? done.fen : step.fen} orientation={step.orientation} movable={done ? null : step.orientation} lastMove={done ? done.move : step.lastMove ?? null} marks={done ? undefined : step.marks} onMove={play} resetKey={resetKey} flash={flash} />
      </div>
      <div aria-live="polite" className="hand-ask">
        {done
          ? <p className="hand-done" data-testid="hand-done">{step.after ?? 'Done.'}</p>
          : <p className="prompt" data-testid="hand-task">{step.task}</p>}
        {other && !done && <p className="muted" data-testid="hand-other">A legal move, but not the one asked for.</p>}
      </div>
      <div className="actions dock split">
        {index > 0 && <button data-testid="lesson-back" onClick={() => { void setMeta(db, key, index - 1); show(index - 1); }}>Back</button>}
        {done
          ? <button className="primary" data-testid="lesson-next" disabled={!armed} onClick={() => void advance()}>Continue</button>
          : <button className="quiet" data-testid="hand-show" disabled={!armed} onClick={() => play(handAnswer(step))}>Show me</button>}
      </div>
    </article>
  );
}
