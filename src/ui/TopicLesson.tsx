import { useEffect, useMemo, useState } from 'react';
import { useDb, useFocusMode } from '../app/store';
import { useArmed, useScreenChange } from '../app/tapGuard';
import { CONCEPT_BY_ID, LESSON_BY_ID, THEMES } from '../content';
import type { Lesson, LessonStep } from '../content/types';
import { getMeta, recordLessonEvent, setMeta } from '../db/db';
import { topicScreens } from '../learn/topicLesson';
import { Board } from './Board';
import { HandLesson } from './HandLesson';
import { LessonTry } from './LessonPlayer';

type TryStep = Extract<LessonStep, { type: 'try' }>;
interface Progress { part: 'read' | 'guided'; index: number }

/** The credit the licence asks for (CC BY-SA): two words and a link, the rest folded. */
function Credit({ lesson }: { lesson: Lesson }) {
  const a = lesson.attribution;
  if (!a) return null;
  return (
    <details className="open-credit" data-testid="lesson-credit">
      <summary>Wikipedia · CC BY-SA</summary>
      <p className="note">
        “<a href={a.url} target="_blank" rel="noreferrer">{a.article}</a>”, Wikipedia contributors, revision {a.revision} ({a.date}),{' '}
        <a href={a.licenceUrl} target="_blank" rel="noreferrer">CC BY-SA 4.0</a>. An excerpt.
      </p>
    </details>
  );
}

/**
 * A lesson of the topic loop (ADR-083): the open text to read, a screen at a time (a diagram
 * with the article's caption and sentences, or a move from the article to find), then the
 * guided positions. A topic back on evidence opens on the guided positions with the reading
 * one tap away ("Read again"). The lesson is finished, and recorded so, after the last guided
 * position; under it, folded, the other lessons on the topic and the links to read more.
 */
export function TopicLesson({ lesson, sessionId, start: startAsked, set: setAsked, onFinished, onExit, showExit = true, onOpenLesson }: {
  lesson: Lesson; sessionId: string | null; start: 'read' | 'guided'; set: 'first' | 'again';
  onFinished: () => void; onExit: () => void; showExit?: boolean; onOpenLesson?: (id: string) => void;
}) {
  const db = useDb();
  useFocusMode();
  // Where it opens is settled when it opens: finishing it changes the topic's state (a test no
  // longer missed, this lesson now read), which must not reopen it on the reading or the other set.
  const [start] = useState(startAsked);
  const [set] = useState(setAsked);
  const concept = CONCEPT_BY_ID.get(lesson.conceptId)!;
  const screens = useMemo(() => topicScreens(lesson), [lesson]);
  const guided = (set === 'again' ? lesson.guidedAgain : lesson.guided) ?? lesson.guided ?? [];
  const key = `topicProgress:${lesson.id}@${lesson.revision}`;
  const [at, setAt] = useState<Progress | null>(null);
  /** "Read again" from the guided positions: the reading, then back to where they were. */
  const [rereading, setRereading] = useState<number | null>(null);
  const total = (start === 'read' ? screens.length : 0) + guided.length;

  useEffect(() => {
    let live = true;
    void (async () => {
      const saved = await getMeta<Progress>(db, key);
      if (!live) return;
      setAt(saved ?? { part: start === 'guided' ? 'guided' : 'read', index: 0 });
      if (!saved) await recordLessonEvent(db, { conceptId: lesson.conceptId, lessonId: lesson.id, url: null, type: 'local-started', ts: Date.now() });
    })();
    return () => { live = false; };
  }, [db, key, lesson, start]);

  const reading = rereading !== null ? rereading : at?.part === 'read' ? at.index : null;
  useScreenChange(`${lesson.id}|${at?.part}|${reading}`);
  const armed = useArmed();
  if (!at) return <p className="muted">Loading lesson</p>;

  async function save(p: Progress) {
    setAt(p);
    await setMeta(db, key, p);
    window.scrollTo(0, 0);
  }
  async function readOn(i: number) {
    if (rereading !== null) {
      if (i + 1 < screens.length) setRereading(i + 1);
      else setRereading(null);
      window.scrollTo(0, 0);
      return;
    }
    await save(i + 1 < screens.length ? { part: 'read', index: i + 1 } : { part: 'guided', index: 0 });
  }
  async function finish() {
    await recordLessonEvent(db, { conceptId: lesson.conceptId, lessonId: lesson.id, url: null, type: 'local-completed', ts: Date.now() });
    await setMeta(db, key, null);
    onFinished();
  }

  const leave = showExit && <button className="quiet" data-testid="lesson-exit" onClick={onExit}>Leave</button>;
  if (reading !== null) {
    const screen = screens[reading]!;
    const part = reading + 1;
    const bar = (
      <div className="lesson-bar">
        <progress value={part} max={rereading !== null ? screens.length : total} aria-label={`Part ${part}`} />
        {leave}
      </div>
    );
    const back = reading > 0 ? <button data-testid="lesson-back" onClick={() => (rereading !== null ? setRereading(reading - 1) : void save({ part: 'read', index: reading - 1 }))}>Back</button> : null;
    if (screen.kind === 'ask') {
      return (
        <article className="lesson is-ask is-open" data-testid="lesson" data-page="ask">
          <header>{bar}</header>
          <LessonTry lesson={lesson} stepIndex={screen.step} step={lesson.steps[screen.step] as TryStep} sessionId={sessionId} context="lesson" prompt={concept.task} onDone={() => void readOn(reading)} back={back} />
        </article>
      );
    }
    const def = reading === 0 && concept.descriptionTheme ? THEMES[concept.descriptionTheme]?.description : undefined;
    return (
      <article className="lesson is-read is-open" data-testid="topic-read" data-screen={reading + 1}>
        <header>
          {bar}
          {reading === 0 && (
            <>
              <p className="kicker">{concept.title}</p>
              <h2 className="lesson-title">{lesson.title}</h2>
              {def && <p className="definition" data-testid="topic-definition">{def}</p>}
            </>
          )}
        </header>
        <div className="lesson-board">
          <Board fen={screen.board.fen} orientation={screen.board.orientation} movable={null} arrows={(screen.board.arrows ?? []).map(([f, t]) => ({ uci: `${f}${t}`, who: 'best' as const }))} />
        </div>
        {screen.board.caption && <p className="open-caption">{screen.board.caption}</p>}
        {screen.paragraphs.map((p, i) => <p className="open-text" key={i}>{p}</p>)}
        <Credit lesson={lesson} />
        <div className="actions dock split">{back}<button className="primary" data-testid="lesson-next" disabled={!armed} onClick={() => void readOn(reading)}>Continue</button></div>
      </article>
    );
  }

  const others = concept.localLessons.filter((id) => id !== lesson.id).map((id) => LESSON_BY_ID.get(id)).filter((l): l is Lesson => !!l);
  const more = (others.length > 0 || (lesson.readMore?.length ?? 0) > 0) && (
    <details className="more" data-testid="read-more">
      <summary>Read more</summary>
      {others.map((l) => <button key={l.id} className="big lesson-name" data-testid="read-more-lesson" onClick={() => onOpenLesson?.(l.id)}>{l.title}</button>)}
      {lesson.readMore?.map((r) => <p key={r.url}><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a></p>)}
    </details>
  );
  return (
    <HandLesson
      key={set}
      lesson={lesson}
      steps={guided}
      progressKey={`topicGuided:${lesson.id}@${lesson.revision}:${set}`}
      record={false}
      showExit={showExit}
      onExit={onExit}
      onFinished={() => void finish()}
      frame={{
        offset: start === 'read' ? screens.length : 0,
        total,
        extra: start === 'guided' && screens.length > 0 ? <button className="quiet" data-testid="read-again" onClick={() => { setRereading(0); window.scrollTo(0, 0); }}>Read again</button> : undefined,
      }}
      lastExtra={more}
    />
  );
}
