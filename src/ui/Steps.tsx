/**
 * "Step by step" (ADR-071): a way to look at a position before moving, offered when a
 * position has stood for a while and after a miss. The owner: "we should build a structured
 * thinking process into it ... a checklist for an assisted position", and of the first step:
 * "what does their pieces no longer protect, or things like that".
 *
 * Three steps, each made of questions the app can check without an opinion of its own:
 *   1. Their move: does it attack something of yours; did it leave something unprotected
 *      (../chess/steps.ts, read from the board);
 *   2. Your checks and captures: how many of each (counted from the legal moves);
 *   3. Your move, then their reply: the move is chosen but not played, the person plays the
 *      other side's best answer, and the engine's answer is shown beside it.
 * Nothing here says what to play or why. The answers are kept as tags on the attempt
 * (`steps:<question>:ok|miss`), so that a later step can be added once these are reliably right.
 *
 * The questions are a list (`QUESTIONS`): more can follow these without the screen changing.
 */
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { applyUci, type Color, fenOf, isCheckmate, legalDests, positionFromFen, sanOf, type Uci } from '../chess/rules';
import { type Attacked, checksAndCaptures, namePieces, ROLE_NAME, whatMoveChanged } from '../chess/steps';
import { bestLineFor } from '../engine/interactive';
import { useArmed, useScreenChange } from '../app/tapGuard';
import { Board } from './Board';

export interface StepsProps {
  /** The position to move in. */
  fen: string;
  /** The move that led to it and the position that move was played in; null when it is not known. */
  last: { before: string; uci: Uci } | null;
  orientation: Color;
  /** The other side's reply when it is known without the engine (a puzzle's own line). */
  knownReply?: (uci: Uci) => Uci | null;
  /** The move is played for real. `tags` say how each question was answered. */
  onCommit: (uci: Uci, tags: string[]) => void;
  /** Back to the position without the steps. */
  onClose: (tags: string[]) => void;
}

type QuestionId = 'attack' | 'guard' | 'checks' | 'captures';
/** The questions in order, and the step each belongs to. A later question is added here. */
const QUESTIONS: { id: QuestionId; step: 0 | 1 }[] = [
  { id: 'attack', step: 0 },
  { id: 'guard', step: 0 },
  { id: 'checks', step: 1 },
  { id: 'captures', step: 1 },
];
const STEP_TITLE = ['Their move', 'Your checks and captures', 'Your move, then their reply'];
const COUNTS = ['0', '1', '2', '3', '4+'];
const SIDE: Record<Color, string> = { white: 'White', black: 'Black' };

const yours = (xs: Attacked[]) => {
  const names = xs.filter((x) => x.role !== 'king').map((x) => `your ${ROLE_NAME[x.role]} on ${x.square}`);
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
};

export function StepByStep({ fen, last, orientation, knownReply, onCommit, onClose }: StepsProps) {
  const armed = useArmed();
  const me = useMemo(() => positionFromFen(fen).turn, [fen]);
  const them: Color = me === 'white' ? 'black' : 'white';
  const change = useMemo(() => (last ? whatMoveChanged(last.before, last.uci) : null), [last]);
  const forcing = useMemo(() => checksAndCaptures(fen), [fen]);
  // Without the move that led here there is nothing to ask about it: the steps begin at the second.
  const questions = useMemo(() => QUESTIONS.filter((q) => change || q.step !== 0), [change]);
  const [answers, setAnswers] = useState<Partial<Record<QuestionId, boolean>>>({});
  const [pending, setPending] = useState<Uci | null>(null);
  const [guess, setGuess] = useState<Uci | null>(null);
  const [reply, setReply] = useState<{ state: 'loading' | 'shown' | 'none' | 'over'; uci?: Uci } | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const asked = useRef(0);
  const current = questions.find((q) => answers[q.id] === undefined) ?? null;
  const step = current ? current.step : 2;
  useScreenChange(`steps|${current?.id ?? 'move'}|${pending ?? ''}|${reply?.state ?? ''}`);

  const tags = (): string[] => [
    'steps',
    ...questions.filter((q) => answers[q.id] !== undefined).map((q) => `steps:${q.id}:${answers[q.id] ? 'ok' : 'miss'}`),
    ...(reply && guess && reply.state === 'shown' ? [`steps:reply:${reply.uci === guess ? 'ok' : 'miss'}`] : []),
  ];

  const truth: Record<QuestionId, number> = {
    attack: change?.attacks.length ?? 0,
    guard: change?.unguarded.length ?? 0,
    checks: forcing.checks.length,
    captures: forcing.captures.length,
  };
  const answer = (id: QuestionId, said: string) => {
    const n = truth[id];
    const ok = id === 'attack' || id === 'guard' ? (said === 'Yes') === n > 0 : said === (n >= 4 ? '4+' : String(n));
    setAnswers((a) => ({ ...a, [id]: ok }));
  };

  const after = useMemo(() => (pending ? applyUci(positionFromFen(fen), pending) : null), [fen, pending]);
  const pendingSan = useMemo(() => (pending ? sanOf(positionFromFen(fen), pending) : ''), [fen, pending]);
  const over = !!after && (isCheckmate(after) || legalDests(after).size === 0);

  function choose(uci: Uci) {
    setPending(uci);
    setGuess(null);
    setReply(null);
  }
  function chooseAgain() {
    setPending(null);
    setGuess(null);
    setReply(null);
    setResetKey((k) => k + 1);
  }
  function predict(uci: Uci) {
    if (!after || !pending) return;
    setGuess(uci);
    const known = knownReply?.(pending) ?? null;
    if (known) return setReply({ state: 'shown', uci: known });
    setReply({ state: 'loading' });
    const id = ++asked.current;
    void bestLineFor(fenOf(after)).then((best) => {
      if (asked.current !== id) return; // another move was chosen meanwhile
      setReply(best && best.pv[0] ? { state: 'shown', uci: best.pv[0] } : { state: 'none' });
    });
  }
  useEffect(() => {
    if (pending && over) setReply({ state: 'over' });
  }, [pending, over]);

  // What the board shows: the answer to the question just answered, until the next is answered.
  const answered = questions.filter((q) => answers[q.id] !== undefined);
  const shownFor = answered[answered.length - 1]?.id ?? null;
  const replySan = after && reply?.uci ? sanOf(after, reply.uci) : '';
  const board = pending && after
    ? {
      fen: fenOf(after), lastMove: pending, movable: !guess && !over ? them : null,
      arrows: reply?.state === 'shown' && reply.uci ? [...(guess && guess !== reply.uci ? [{ uci: guess, who: 'you' as const }] : []), { uci: reply.uci, who: 'best' as const }] : [],
      rings: [], marks: [] as string[], onMove: predict,
    }
    : {
      fen, lastMove: last?.uci ?? null, movable: step === 2 ? me : null,
      arrows: shownFor === 'checks' ? forcing.checks.map((m) => ({ uci: m.uci, who: 'you' as const })) : shownFor === 'captures' ? forcing.captures.map((m) => ({ uci: m.uci, who: 'other' as const })) : [],
      rings: shownFor === 'attack' ? (change?.attacks ?? []).map((a) => ({ square: a.square, from: a.from })) : [],
      marks: shownFor === 'guard' ? (change?.unguarded ?? []).map((u) => u.square) : [],
      onMove: choose,
    };

  const fact = (id: QuestionId): string => {
    if (id === 'attack') {
      const a = change?.attacks ?? [];
      if (!a.length) return 'It attacks nothing unprotected, and nothing worth more than the attacker.';
      const check = a.some((x) => x.role === 'king');
      const rest = yours(a);
      return check ? `It is check${rest ? `, and it attacks ${rest}` : ''}.` : `It attacks ${rest}.`;
    }
    if (id === 'guard') return change?.unguarded.length ? `It no longer protects ${namePieces(change.unguarded)}, and nothing else does.` : 'It left nothing unprotected.';
    const list = id === 'checks' ? forcing.checks : forcing.captures;
    const word = id === 'checks' ? 'check' : 'capture';
    return list.length ? `${list.length} ${word}${list.length === 1 ? '' : 's'}: ${list.map((m) => m.san).join(', ')}.` : `No ${word}s.`;
  };
  const ask: Record<QuestionId, string> = {
    attack: `${SIDE[them]} played ${change?.san ?? ''}. Does it attack something of yours?`,
    guard: 'Did it leave something of theirs unprotected?',
    checks: 'How many checks do you have?',
    captures: 'How many captures do you have?',
  };
  const mark = (ok: boolean | undefined) => <span className={`sbs-mark${ok ? ' is-ok' : ''}`} aria-hidden="true">{ok ? '✓' : '•'}</span>;
  const said = (ok: boolean | undefined) => <span className="sr-only">{ok ? 'Right. ' : 'Not what you said. '}</span>;
  /** A step that is done, in one line: each answer with its mark. */
  const brief = (id: QuestionId): string => {
    if (id === 'attack') {
      const a = change?.attacks ?? [];
      return a.length ? (a.some((x) => x.role === 'king') ? `check${yours(a) ? `, attacks ${yours(a)}` : ''}` : `attacks ${yours(a)}`) : 'attacks nothing';
    }
    if (id === 'guard') return change?.unguarded.length ? `left ${namePieces(change.unguarded)} unprotected` : 'left nothing unprotected';
    return fact(id).replace(/\.$/, '');
  };
  const summary = (s: 0 | 1): ReactNode => (
    <p className="sbs-sum" data-testid={`steps-sum-${s + 1}`}>
      {questions.filter((q) => q.step === s).map((q) => <span key={q.id} data-ok={answers[q.id]}>{mark(answers[q.id])}{said(answers[q.id])}{brief(q.id)}</span>)}
    </p>
  );
  /** In the step in hand: the answer to the question just answered, in full, over the next question. */
  const lastFact = (s: 0 | 1): ReactNode => {
    const q = questions.filter((x) => x.step === s && answers[x.id] !== undefined).pop();
    return q ? <p className="sbs-fact" data-testid={`steps-fact-${q.id}`} data-ok={answers[q.id]}>{mark(answers[q.id])}<span>{said(answers[q.id])}{fact(q.id)}</span></p> : null;
  };

  const steps = [0, 1, 2].filter((s) => s !== 0 || change) as (0 | 1 | 2)[];
  const ready = !!pending && !!reply && reply.state !== 'loading';
  return (
    <div className="sbs" data-testid="steps" data-step={current?.id ?? (pending ? (reply ? 'reply' : 'predict') : 'move')}>
      <Board fen={board.fen} orientation={orientation} movable={board.movable} lastMove={board.lastMove} arrows={board.arrows} rings={board.rings} marks={board.marks} onMove={board.onMove} resetKey={resetKey} />
      <ol className={`sbs-list${pending ? ' is-brief' : ''}`}>
        {steps.map((s) => {
          // Once the reply is known the one thing to do is the button under it: the step's block is no longer the filled one.
          const state = s < step ? 'done' : s === step ? (ready ? 'said' : 'now') : 'todo';
          return (
            <li key={s} className={`sbs-item is-${state}`} data-testid={`step-${s + 1}`} data-state={state}>
              <p className="sbs-title"><span className="sbs-dot" aria-hidden="true">{state === 'done' ? '✓' : ''}</span>{STEP_TITLE[s]}</p>
              {state === 'done' && s !== 2 && summary(s as 0 | 1)}
              {state === 'now' && s !== 2 && lastFact(s as 0 | 1)}
              {state === 'now' && current && (
                <div className="sbs-ask">
                  <p data-testid="steps-question">{ask[current.id]}</p>
                  <div className="sbs-answers" role="group" aria-label={ask[current.id]}>
                    {(current.id === 'attack' || current.id === 'guard' ? ['No', 'Yes'] : COUNTS).map((c) => (
                      <button key={c} data-testid={`steps-say-${c.replace('+', 'plus').toLowerCase()}`} disabled={!armed} onClick={() => answer(current.id, c)}>{c}</button>
                    ))}
                  </div>
                </div>
              )}
              {(state === 'now' || state === 'said') && s === 2 && (
                <div className="sbs-ask">
                  {!pending && <p data-testid="steps-question">Play the move you would choose. It is not played for real yet.</p>}
                  {pending && !reply && <p data-testid="steps-question">You chose {pendingSan}. Now play {SIDE[them]}’s best reply to it.</p>}
                  {pending && reply?.state === 'over' && <p data-testid="steps-reply">{pendingSan} {after && isCheckmate(after) ? 'is checkmate: there is no reply.' : 'leaves no legal move: stalemate.'}</p>}
                  {pending && reply?.state === 'loading' && <p className="sbs-wait">You chose {pendingSan}. Asking the engine for its reply</p>}
                  {pending && reply?.state === 'none' && <p data-testid="steps-reply">You chose {pendingSan}. The engine did not answer on this device.</p>}
                  {pending && reply?.state === 'shown' && <p data-testid="steps-reply" data-ok={reply.uci === guess}>You chose {pendingSan}. The engine plays {replySan}{reply.uci === guess ? ' too' : ''}.</p>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div className={`actions dock sbs-dock${ready ? ' split' : ''}`}>
        {!ready && <button className="quiet" data-testid="steps-close" disabled={!armed} onClick={() => onClose(tags())}>Without the steps</button>}
        {ready && pending && (
          <>
            <button data-testid="steps-again" disabled={!armed} onClick={chooseAgain}>Another move</button>
            <button className="primary" data-testid="steps-play" disabled={!armed} onClick={() => onCommit(pending, tags())}>Play {pendingSan}</button>
          </>
        )}
      </div>
    </div>
  );
}
