/**
 * One shared position to solve (ADR-090): the line of a "Find the move" link, played as the
 * tour's position is. The other side's replies play by themselves, any mate is accepted, a
 * wrong move stands for a moment and is taken back, and the answer can be shown (a quiet link
 * until two moves have missed, then a button). Nothing here is recorded as practice.
 * Once solved, "Send it on" passes the same position on with a mark per move (ADR-099).
 */
import { useEffect, useRef, useState } from 'react';
import { applyUci, fenOf, isLegalUci, positionFromFen, type Uci } from '../chess/rules';
import { expectedMove, type PuzzleRun, startRun, submitMove } from '../puzzles/run';
import type { Puzzle } from '../puzzles/types';
import { Board } from './Board';
import type { Mark } from '../share/day';
import { findText } from '../share/findText';
import { type DaySharer, sendDay } from '../share/send';
import { tryHref } from '../share/tryLink';
import { appAddress } from './Share';

const TAKE_BACK_MS = 650;
const REPLY_MS = 450;

export function FindTheMove({ puzzle, nextLabel, onNext }: { puzzle: Puzzle; nextLabel: string; onNext: () => void }) {
  const [run, setRun] = useState<PuzzleRun>(() => startRun(puzzle));
  const [fen, setFen] = useState(run.fen);
  const [last, setLast] = useState<Uci | null>(run.setupMove);
  const [misses, setMisses] = useState(0);
  const [moved, setMoved] = useState(false);
  const [locked, setLocked] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [said, setSaid] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const n = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  useEffect(() => heading.current?.focus(), []);
  const side = run.solver === 'white' ? 'White' : 'Black';

  function play(uci: Uci, answer = false) {
    const pos = positionFromFen(run.fen);
    if (run.done || locked || !isLegalUci(pos, uci)) return setResetKey((k) => k + 1);
    const after = fenOf(applyUci(pos, uci));
    const r = submitMove(run, uci);
    setFen(after);
    setLast(uci);
    if (r.verdict === 'wrong') {
      setLocked(true);
      setFlash(`wrong:${++n.current}`);
      timer.current = setTimeout(() => {
        setFen(run.fen);
        setLast(run.played.at(-1) ?? run.setupMove);
        setResetKey((k) => k + 1);
        setMisses((m) => m + 1);
        setLocked(false);
      }, TAKE_BACK_MS);
      return;
    }
    setFlash(`right:${++n.current}`);
    setMarks((m) => [...m, answer ? 'miss' : misses > 0 ? 'help' : 'hit']);
    setMoved(true);
    setMisses(0);
    if (r.verdict === 'solved') return setRun(r.run);
    // The other side's reply comes a moment after the right move, so both are seen.
    setLocked(true);
    timer.current = setTimeout(() => {
      setRun(r.run);
      setFen(r.run.fen);
      setLast(r.reply ?? null);
      setLocked(false);
    }, REPLY_MS);
  }

  async function sendOn() {
    const text = findText(marks, tryHref(puzzle, appAddress()));
    const how = await sendDay(navigator as DaySharer, { text });
    if (how === 'copied') {
      setSaid('Copied');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaid(null), 2000);
    } else if (how === 'failed') setShown(text);
  }

  return (
    <div className="find-move" data-testid="find-move" data-solved={run.done} data-ply={run.ply} data-locked={locked}>
      <div className="tour-board">
        <Board fen={fen} orientation={run.solver} movable={run.done || locked ? null : run.solver} lastMove={last} onMove={play} resetKey={resetKey} flash={flash} />
      </div>
      <div className="tour-say" role="status">
        {run.done ? (
          <p className="tour-verdict" data-testid="find-move-solved">Solved.</p>
        ) : (
          <>
            <h1 className="tour-ask" ref={heading} tabIndex={-1}>{side} to move. Find the best move.</h1>
            <p className="muted">{misses > 0 ? 'Not that one. Try another move.' : moved ? 'Right. Find the next move.' : 'Tap a piece, then the square it goes to.'}</p>
          </>
        )}
      </div>
      <div className="tour-actions">
        {run.done
          ? (
            <>
              <button className="primary big" data-testid="find-move-next" onClick={onNext}>{nextLabel}</button>
              <button className="big" data-testid="find-move-send" aria-live="polite" onClick={() => void sendOn()}>{said ?? 'Send it on'}</button>
              {shown && <pre className="share-text" data-testid="find-move-text">{shown}</pre>}
            </>
          )
          : <button className={misses >= 2 ? 'big' : 'link quiet-link'} data-testid="find-move-show" data-offered={misses >= 2} disabled={locked} onClick={() => play(expectedMove(run), true)}>Show the answer</button>}
      </div>
    </div>
  );
}
