/**
 * "Try a move" (ADR-081), in place of the questions of ADR-071. The owner used those once,
 * answered all four rightly and then lost a piece to a reply nothing had asked about: "the
 * steps didn't actually help me find the solution".
 *
 * Here a move is put on the board without being played. The other side's best reply is shown
 * with what the engine's line does to the material, in pieces (../chess/cost.ts). The line can
 * be walked a move at a time. Then: another move, or this one for real. One more thing can be
 * looked at before any move: what the other side would play if it were its turn.
 *
 * Nothing says a move is good or bad: the reply and the count are the evidence.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { applyUci, type Color, fenAfter, isCheckmate, legalDests, positionFromFen, sanOf, type Uci } from '../chess/rules';
import { costLine, costOf, passed } from '../chess/cost';
import { bestLineFor } from '../engine/interactive';
import { useArmed, useScreenChange } from '../app/tapGuard';
import { Board } from './Board';

export interface StepsProps {
  /** The position to move in. */
  fen: string;
  /** The move that led to it; null when it is not known. */
  last: { before: string; uci: Uci } | null;
  orientation: Color;
  /** The other side's reply when it is known without the engine (a puzzle's own line). */
  knownReply?: (uci: Uci) => Uci | null;
  /** The move is played for real. `tags` say how many moves were tried. */
  onCommit: (uci: Uci, tags: string[]) => void;
  /** Back to the position. */
  onClose: (tags: string[]) => void;
}

const SIDE: Record<Color, string> = { white: 'White', black: 'Black' };
/** How much of the engine's line is counted and can be walked. */
const LINE_PLIES = 10;

type Shown =
  | { state: 'loading' }
  /** The line after the move tried (or after a pass): the reply first. */
  | { state: 'line'; line: Uci[]; cost: string }
  | { state: 'over'; cost: string }
  | { state: 'none' };

export function StepByStep({ fen, last, orientation, knownReply, onCommit, onClose }: StepsProps) {
  const armed = useArmed();
  const me = useMemo(() => positionFromFen(fen).turn, [fen]);
  const them: Color = me === 'white' ? 'black' : 'white';
  const [tried, setTried] = useState<Uci | null>(null);
  /** Looking at what the other side would do with the move. */
  const [threat, setThreat] = useState(false);
  const [shown, setShown] = useState<Shown | null>(null);
  /** How many moves of the line are on the board: 1 is the reply. */
  const [at, setAt] = useState(1);
  const [resetKey, setResetKey] = useState(0);
  const tries = useRef(0);
  const asked = useRef(0);
  const pass = useMemo(() => passed(fen), [fen]);
  useScreenChange(`try|${tried ?? ''}|${threat}|${shown?.state ?? ''}|${at}`);
  const tags = (): string[] => ['steps', `steps:tried:${tries.current}`];

  const base = threat && pass ? pass : fen;
  const triedSan = useMemo(() => (tried ? sanOf(positionFromFen(fen), tried) : ''), [fen, tried]);
  // The moves on the board beyond the position asked: the move tried, then the line as far as it has been walked.
  const played = useMemo(() => {
    const line = shown?.state === 'line' ? shown.line.slice(0, at) : [];
    return threat ? line : tried ? [tried, ...line] : [];
  }, [shown, at, threat, tried]);
  const boardFen = useMemo(() => (played.length ? fenAfter(base, played) : fen), [base, fen, played]);

  function ask(from: string, lead: Uci[], known: Uci | null) {
    setShown({ state: 'loading' });
    setAt(1);
    const id = ++asked.current;
    const start = fenAfter(from, lead);
    void bestLineFor(start).then((best) => {
      if (asked.current !== id) return; // another move was tried meanwhile
      const line = (best?.pv.length ? best.pv : known ? [known] : []).slice(0, LINE_PLIES);
      if (!line.length) return setShown({ state: 'none' });
      setShown({ state: 'line', line, cost: costLine(costOf(from, [...lead, ...line])) });
    });
  }
  function tryMove(uci: Uci) {
    tries.current++;
    setThreat(false);
    setTried(uci);
    const after = applyUci(positionFromFen(fen), uci);
    if (isCheckmate(after) || legalDests(after).size === 0) return setShown({ state: 'over', cost: isCheckmate(after) ? `${SIDE[me]} mates.` : 'Stalemate.' });
    ask(fen, [uci], knownReply?.(uci) ?? null);
  }
  function another() {
    asked.current++;
    setTried(null);
    setThreat(false);
    setShown(null);
    setAt(1);
    setResetKey((k) => k + 1);
  }
  function seeThreat() {
    if (!pass) return;
    setTried(null);
    setThreat(true);
    ask(pass, [], null);
  }
  useEffect(() => () => { asked.current++; }, []);

  const line = shown?.state === 'line' ? shown.line : [];
  const replySan = useMemo(() => {
    if (!line[0]) return '';
    try {
      return sanOf(positionFromFen(fenAfter(base, threat ? [] : tried ? [tried] : [])), line[0]);
    } catch {
      return '';
    }
  }, [base, line, threat, tried]);
  const lastShown = played.length ? played[played.length - 1]! : last?.uci ?? null;
  const open = !tried && !threat;
  const ready = shown !== null && shown.state !== 'loading';
  const title = open ? 'Try a move' : shown?.state === 'loading' || !shown ? '' : threat ? (replySan ? `${SIDE[them]} would play ${replySan}` : '') : shown.state === 'line' ? `${SIDE[them]} answers ${replySan}` : triedSan;
  const cost = shown?.state === 'line' || shown?.state === 'over' ? shown.cost : shown?.state === 'none' ? 'No answer from the engine.' : '';

  return (
    <div className="try" data-testid="steps" data-state={open ? 'open' : shown?.state ?? ''} data-tried={tried ?? ''} data-threat={threat} data-at={at} data-line={line.join(' ')}>
      <Board
        fen={boardFen}
        orientation={orientation}
        movable={open ? me : null}
        lastMove={lastShown}
        line={!open && played.length > (tried ? 1 : 0) ? 'other' : null}
        onMove={tryMove}
        resetKey={resetKey}
      />
      <div className="try-say" aria-live="polite">
        {!open && tried && <p className="muted" data-testid="steps-tried">{triedSan}</p>}
        <p className="prompt" data-testid="steps-title">{title}</p>
        {ready && <p className="try-cost" data-testid="steps-cost">{cost}</p>}
        {ready && line.length > at && <button className="quiet try-line" data-testid="steps-line" disabled={!armed} onClick={() => setAt((n) => n + 1)}>{at === 1 ? 'See the line' : 'Next move'}</button>}
      </div>
      <div className={`actions dock${ready && tried ? ' split' : ''}`}>
        {open && pass && <button className="quiet" data-testid="steps-threat" disabled={!armed} onClick={seeThreat}>{SIDE[them]}’s threat</button>}
        {open && <button className="quiet" data-testid="steps-close" disabled={!armed} onClick={() => onClose(tags())}>Back</button>}
        {ready && <button data-testid="steps-again" disabled={!armed} onClick={another}>{tried ? 'Another move' : 'Try a move'}</button>}
        {ready && tried && <button className="primary" data-testid="steps-play" disabled={!armed} onClick={() => onCommit(tried, tags())}>Play {triedSan}</button>}
      </div>
    </div>
  );
}
