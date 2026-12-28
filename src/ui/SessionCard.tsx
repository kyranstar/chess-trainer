import { Chessground } from '@lichess-org/chessground';
import { type ReactNode, useEffect, useRef } from 'react';
import { INITIAL_FEN } from 'chessops/fen';
import { turnOf } from '../chess/rules';
import { positionInWords } from '../chess/words';
import { CONCEPT_BY_ID, LESSON_BY_ID } from '../content';
import type { BlockKind, SessionRecord } from '../db/types';
import { dayLine } from '../schedule/dayLine';
import { HARDER_POINTS, type PracticeDifficulty } from '../schedule/difficulty';
import { Tick } from './Home';

const icons = {
  learn: 'M12 6C9 4 6 4 2 4v14c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 0-10 2zm0 0v14',
  apply: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  test: 'M5 21V4c6-4 9 4 15 0v10c-6 4-9-4-15 0',
  review: 'M3 5v5h5M3.5 10a9 9 0 1 1 2 8M12 7v5l3 2',
  play: 'M6 21h12M7 18l2-6H6L4 6l5 2 3-5 3 5 5-2-2 6h-3l2 6zM9 12h6',
  reflect: 'M14 5l5 5M4 20l1-5L17 3a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L9 19z',
  clock: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M12 6.5V12l3.5 2',
  settings: 'M3 7h9m5 0h4M3 17h4m5 0h9M17 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M12 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  plan: 'M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1',
  mix: 'M3 6h2c6 0 8 12 14 12h2m-3-3 3 3-3 3M3 18h2c2 0 3.5-1.5 5-3.5M14 9.5C15.5 7.5 17 6 19 6h2m-3-3 3 3-3 3',
} satisfies Record<BlockKind | 'clock' | 'settings' | 'plan' | 'mix', string>;

export function SessionIcon({ name }: { name: keyof typeof icons }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>;
}

/** A read-only thumbnail, independent of the interactive board and its move handlers. */
function Diagram({ fen, orientation }: { fen: string; orientation: 'white' | 'black' }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const board = Chessground(el.current!, { fen, orientation, viewOnly: true, animation: { enabled: false } });
    return () => board.destroy();
  }, [fen, orientation]);
  return (
    <div className="session-diagram" data-testid="session-diagram" data-fen={fen} data-orientation={orientation}
      role="img" aria-label={`Chess board, ${turnOf(fen)} to move. ${positionInWords(fen)}`}>
      <div ref={el} />
    </div>
  );
}

export function DifficultyPicker({ value, onChange }: { value: PracticeDifficulty; onChange: (value: PracticeDifficulty) => void }) {
  return (
    <fieldset className="difficulty">
      <legend>Practice difficulty</legend>
      <div>
        <label><input type="radio" name="difficulty" checked={value === 'ferry'} onChange={() => onChange('ferry')} />Standard</label>
        <label><input type="radio" name="difficulty" checked={value === 'bridge'} onChange={() => onChange('bridge')} />Harder</label>
      </div>
      <p>Harder raises today’s practice target by {HARDER_POINTS} puzzle points.</p>
    </fieldset>
  );
}

export function SessionCard({ session, resume, begun, harder, action, plan, settings }: {
  session: SessionRecord;
  resume: boolean;
  begun: boolean;
  harder: boolean;
  action: ReactNode;
  plan: ReactNode;
  settings?: ReactNode;
}) {
  const study = session.kind !== 'play';
  const day = dayLine(session);
  const remaining = session.blocks.filter((b) => b.status === 'pending' || b.status === 'active');
  const minutes = study && !resume ? session.budgetMin
    : Math.max(1, Math.round(remaining.reduce((sum, b) => sum + Math.max(0, b.budgetSec - b.spentSec), 0) / 60));
  // Only a published lesson example can appear here. Never sample a test, review or unseen practice position.
  const id = session.blocks.find((b) => b.kind === 'learn' && b.status !== 'skipped')?.conceptId;
  const topic = id && CONCEPT_BY_ID.get(id);
  const lesson = topic ? LESSON_BY_ID.get(topic.localLessons[0] ?? '') : undefined;
  const diagram = study ? lesson?.byHand?.[0] ?? lesson?.steps.find((s) => s.type === 'board') : { fen: INITIAL_FEN, orientation: 'white' as const };
  const current = day.parts.find((p) => !p.done);

  return (
    <section className="session-card" data-testid="today-card" data-kind={session.kind ?? 'study'}>
      <div className="session-intro">
        <div className="session-meta">
          <p>{!study ? 'Play day' : resume && harder ? 'Harder practice' : 'Today’s training'}</p>
          <span data-testid={resume ? 'today-left' : 'today-length'}><SessionIcon name="clock" />{minutes} min{resume ? ' left' : ''}</span>
        </div>
        <h2>{day.title}</h2>
        {!begun && (day.line ? <p data-testid="today-line">{day.line}</p>
          : lesson?.byHand?.[0]?.capture && <p>{lesson.title}</p>)}
      </div>
      {diagram && <Diagram {...diagram} />}
      {day.parts.length > 1 && <div className="session-steps" role="list" aria-label="Session order">
        {day.parts.map((part, i) => (
          <span key={i} role="listitem" className={part.done ? 'is-done' : ''} aria-current={resume && part === current ? 'step' : undefined}>
            <i>{part.done ? <Tick size={18} /> : <SessionIcon name={part.kind} />}</i>
            {part.label}{part.done && <b className="sr-only"> completed</b>}
          </span>
        ))}
      </div>}
      <div className="session-action">{action}</div>
      <div className="session-tools">
        <details name="session-tools" data-testid="plan">
          <summary><SessionIcon name="plan" />Session plan</summary>
          <div className="session-tool-body">{plan}</div>
        </details>
        {settings && (
          <details name="session-tools" data-testid="today-options">
            <summary><SessionIcon name="settings" />{harder ? 'Harder practice' : 'Settings'}</summary>
            <div className="session-tool-body">{settings}</div>
          </details>
        )}
      </div>
    </section>
  );
}
