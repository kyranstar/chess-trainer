/**
 * The climb (ADR-091): positions from the pack, each one 50 harder after a solve, until the
 * third miss. No hints, no clock. Its answers are recorded as practice under a "climb:" id, so
 * they move the practice level as any new position does and a miss comes back in review.
 */
import { useRef, useState } from 'react';
import { href } from '../app/router';
import { type Learner, usePool } from '../app/store';
import type { Attempt } from '../db/types';
import { CLIMB, climbBest, climbId, climbStart, climbState, resumableClimb } from '../puzzles/climb';
import { selectPuzzles } from '../puzzles/select';
import { localDate } from '../schedule/session';
import { PuzzleStream } from './runners';

const shortDate = (ts: number) => new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export function ClimbRun({ learner }: { learner: Learner }) {
  const pool = usePool();
  const [round, setRound] = useState(0);
  if (!pool || !learner.ready) return <p className="muted">Loading positions</p>;
  // The pool is handed down: a new climb's own first render may not have it yet.
  // A climb left a moment ago (a reload, an update) goes on where it was; "Climb again" starts a new one.
  return <OneClimb key={round} pool={pool} learner={learner} resume={round === 0} onAgain={() => setRound((r) => r + 1)} />;
}

function OneClimb({ pool, learner, resume, onAgain }: { pool: NonNullable<ReturnType<typeof usePool>>; learner: Learner; resume: boolean; onAgain: () => void }) {
  const [left0] = useState(() => (resume ? resumableClimb(learner.attempts, localDate(Date.now()), Date.now()) : null));
  const [start] = useState(() => left0?.start ?? climbStart(learner.level.level));
  const [id] = useState(() => left0?.id ?? climbId(localDate(Date.now()), Date.now(), start));
  const [answers, setAnswers] = useState<Attempt[]>(() => left0?.answers ?? []);
  const [ended, setEnded] = useState(false);
  const state = climbState(start, answers);
  const height = useRef(state.height);
  height.current = state.height;
  // The best before this climb, read once: the end compares against it.
  const [before] = useState(() => climbBest(learner.attempts, id));

  if (ended) {
    const top = state.top;
    const isBest = top !== null && (!before || top > before.top);
    return (
      <div className="climb-end" data-testid="climb-end" data-top={top ?? ''} data-best={isBest}>
        <h1>{top === null ? 'No position solved.' : `Reached ${top}.`}</h1>
        {isBest ? <p className="climb-best is-new" data-testid="climb-best">New best.</p>
          : before && <p className="climb-best" data-testid="climb-best">Best {before.top} · {shortDate(before.ts)}</p>}
        <div className="actions stack">
          <button className="primary big" data-testid="climb-again" onClick={onAgain}>Climb again</button>
          <a className="button big" href={href('today')}>Today</a>
        </div>
      </div>
    );
  }
  const left = CLIMB.MISSES - state.misses;
  return (
    <div className="climb" data-testid="climb" data-height={state.height} data-misses={state.misses}>
      <PuzzleStream
        pick={(exclude, i) => selectPuzzles(pool.puzzles, { target: height.current, window: CLIMB.WINDOW, count: 1, exclude, seed: `${id}|${i}` })[0] ?? null}
        context="practice" conceptId={null} sessionId={id} allowHints={false} seen={learner.seen}
        stop={state.over}
        note={() => `${height.current} · ${left} ${left === 1 ? 'miss' : 'misses'} left`}
        onAttempt={(a) => setAnswers((list) => [...list, a])}
        onFinished={() => setEnded(true)}
      />
    </div>
  );
}

