/**
 * The way in (ADR-066, owner: "Try first. Let's do a real nice guided tour or something,
 * keeping it concise"). Nobody needs an account to start. A new device gets four short
 * screens, each with one thing to do: the welcome, one real position to solve, how a day
 * goes, and Chess.com for those who play there. Any of them can be left with "Skip", and the
 * tour never comes back.
 *
 * The tour shows the app; it does not teach chess. Its position is a real puzzle from the
 * pack and says no more than the app's own mate-in-one exercise does; the board and the
 * chess library decide what is right. Nothing in the tour is recorded as practice.
 */
import { useEffect, useRef, useState } from 'react';
import { applyUci, fenOf, isCheckmate, isLegalUci, positionFromFen, type Uci } from '../chess/rules';
import type { TrainerDB } from '../db/db';
import { Board } from '../ui/Board';
import { probeStorage } from './device';
import { AppMark, LinkChessCom, Screen } from './Onboarding';
import { TOUR_POSITION } from './tourPosition';
import type { AccountService } from './types';
import { setTourStep } from './usage';

/** How long a wrong move stands before it is taken back. */
const TAKE_BACK_MS = 650;

export function Welcome({ service, error, onTry, onAbout }: { service: AccountService; error?: string; onTry: () => void; onAbout?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // What the browser will keep, found by trying; until it is known nothing is said.
  const [storage, setStorage] = useState<'kept' | 'page' | 'none' | null>(null);
  useEffect(() => setTourStep(1), []);
  useEffect(() => {
    let live = true;
    void probeStorage().then((s) => live && setStorage(s));
    return () => {
      live = false;
    };
  }, []);
  return (
    <Screen testid="welcome" className="welcome">
      <AppMark />
      <h1>Chess Trainer</h1>
      <p className="lede">Ten minutes a day. A short lesson, positions to solve, and a check on what stuck.</p>
      <div className="welcome-board" aria-hidden>
        <Board fen={TOUR_POSITION.fen} orientation="white" movable={null} label="A position from the practice" />
      </div>
      {(failed ?? error) && <p className="note is-error" role="alert" data-testid="sign-in-error">{failed ?? error}</p>}
      {storage === 'page' && <p className="note" data-testid="storage-warning">This browser is not keeping data (a private window, or site data blocked). You can try the app, but your progress will not be kept.</p>}
      {storage === 'none' && <p className="note is-error" data-testid="storage-none">This browser cannot keep anything for the app (site data is blocked), so it cannot run here. Open it in an ordinary window, or allow site data for this page.</p>}
      <button className="primary big" data-testid="tour-try" disabled={storage === 'none'} onClick={onTry}>Try a position</button>
      <button className="link quiet-link" data-testid="tour-have-account" disabled={busy} onClick={() => {
        setBusy(true);
        setFailed(null);
        service.signIn().catch((e: Error) => setFailed(e.message)).finally(() => setBusy(false));
      }}>I have an account</button>
      <p className="muted small welcome-foot">Free. No account needed. A daily count of use is kept.{onAbout && <> <button className="link" data-testid="tour-about" onClick={onAbout}>What is saved</button></>}</p>
    </Screen>
  );
}

function Dots({ step }: { step: 2 | 3 | 4 }) {
  return (
    <span className="tour-dots" role="img" aria-label={`Step ${step - 1} of 3`}>
      {[2, 3, 4].map((n) => <span key={n} className={n <= step ? 'is-on' : ''} />)}
    </span>
  );
}

const PIECE_NAME: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

/** The position in words, read off the FEN: "White: king g2, queen e2, …. Black: …". For someone who cannot see the board. */
export function positionInWords(fen: string): string {
  const side: Record<'White' | 'Black', string[]> = { White: [], Black: [] };
  fen.split(' ')[0]!.split('/').forEach((row, r) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch);
        continue;
      }
      side[ch === ch.toUpperCase() ? 'White' : 'Black'].push(`${PIECE_NAME[ch.toLowerCase()]} ${'abcdefgh'[file]}${8 - r}`);
      file++;
    }
  });
  // By kind, kings first; within a kind by square, a to h.
  const order = (list: string[]) => ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'].flatMap((n) => list.filter((p) => p.startsWith(n)).sort((x, y) => x.slice(-2).localeCompare(y.slice(-2))));
  return `White: ${order(side.White).join(', ')}. Black: ${order(side.Black).join(', ')}.`;
}

function Position({ onNext }: { onNext: () => void }) {
  const start = TOUR_POSITION.fen;
  const [fen, setFen] = useState<string>(start);
  const [last, setLast] = useState<Uci | null>(null);
  const [misses, setMisses] = useState(0);
  const [solved, setSolved] = useState(false);
  const [locked, setLocked] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const n = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  // The screen changed: a keyboard or a screen reader starts at its heading, not at the top of the document.
  useEffect(() => heading.current?.focus(), []);

  function play(uci: Uci) {
    const pos = positionFromFen(start);
    if (solved || locked || !isLegalUci(pos, uci)) return setResetKey((k) => k + 1);
    const after = applyUci(pos, uci);
    setFen(fenOf(after));
    setLast(uci);
    if (isCheckmate(after)) {
      setSolved(true);
      setFlash(`right:${++n.current}`);
      return;
    }
    // Not mate: the move stands for a moment, then is taken back, and nothing is said about why.
    setLocked(true);
    setFlash(`wrong:${++n.current}`);
    timer.current = setTimeout(() => {
      setFen(start);
      setLast(null);
      setResetKey((k) => k + 1);
      setMisses((m) => m + 1);
      setLocked(false);
    }, TAKE_BACK_MS);
  }

  return (
    <>
      <div className="tour-board">
        <Board fen={fen} orientation="white" movable={solved || locked ? null : 'white'} lastMove={last} onMove={play} resetKey={resetKey} flash={flash} label={`Chess board. ${positionInWords(fen)}`} />
      </div>
      {/* Said aloud as it changes: the board gives a screen reader nothing by itself. */}
      <div className="tour-say" role="status">
        {solved ? (
          <p className="tour-verdict" data-testid="tour-solved">Checkmate.</p>
        ) : (
          <>
            <h1 className="tour-ask" ref={heading} tabIndex={-1}>White to move. Checkmate in one.</h1>
            <p className="muted">{misses === 0 ? 'Tap a piece, then the square it goes to.' : 'Not mate. Try another move.'}</p>
          </>
        )}
      </div>
      <div className="tour-actions">
        {/* The answer can be shown from the start: the board cannot be played without a pointer, and nobody should be stuck here.
            It is a quiet link until two moves have missed, then a button. */}
        {solved
          ? <button className="primary big" data-testid="tour-continue" onClick={onNext}>Continue</button>
          : <button className={misses >= 2 ? 'big' : 'link quiet-link'} data-testid="tour-show" data-offered={misses >= 2} disabled={locked} onClick={() => play(TOUR_POSITION.answer)}>Show the answer</button>}
      </div>
    </>
  );
}

const DAY = [
  { name: 'Learn', what: 'A short lesson' },
  { name: 'Practise', what: 'Positions to solve, harder as you get them right' },
  { name: 'Test', what: 'A few new ones, to see what stuck' },
];

/** Screens two to four. `onDone` is called when the tour is finished or left. */
export function Tour({ db, onDone }: { db: TrainerDB; onDone: () => void }) {
  const [step, setStep] = useState<2 | 3 | 4>(2);
  useEffect(() => {
    setTourStep(step);
    // A step starts at its top, wherever the screen before it had been scrolled to.
    window.scrollTo(0, 0);
  }, [step]);
  /** The heading of a step takes the focus when the step appears. */
  const dayHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (step === 3) dayHeading.current?.focus();
  }, [step]);
  const finish = () => {
    setTourStep(4);
    onDone();
  };
  return (
    <div className="page onboard tour" data-testid="tour-step" data-step={step}>
      <div className="tour-top">
        <Dots step={step} />
        <button className="link quiet-link" data-testid="tour-skip" onClick={onDone}>Skip</button>
      </div>
      <div className="tour-body" key={step}>
        {step === 2 && <Position onNext={() => setStep(3)} />}
        {step === 3 && (
          <>
            <h1 ref={dayHeading} tabIndex={-1}>Ten minutes a day</h1>
            <ol className="tour-day">
              {DAY.map((d, i) => (
                <li key={d.name}><span className="tour-num" aria-hidden>{i + 1}</span><span><strong>{d.name}</strong><span className="muted">{d.what}</span></span></li>
              ))}
            </ol>
            <p className="lede">What you miss comes back until it sticks.</p>
            <div className="tour-actions"><button className="primary big" data-testid="tour-continue" onClick={() => setStep(4)}>Continue</button></div>
          </>
        )}
        {step === 4 && <LinkChessCom db={db} onDone={finish} skipLabel="I don’t play on Chess.com" heading="Play on Chess.com?" lede="Positions from your games are added to practice." />}
      </div>
    </div>
  );
}
