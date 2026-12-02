/**
 * The way in (ADR-066, owner: "Try first. Let's do a real nice guided tour or something,
 * keeping it concise"). Nobody needs an account to start. A new device gets a few short
 * screens, each with one thing to do: the welcome, one real position to solve, one question
 * (how much chess the person has played, ADR-067), how a day goes, and Chess.com for those
 * who play there. Any of them can be left with "Skip", and the tour never comes back.
 *
 * Before Chess.com it asks for the one thing the owner wants of a new person and that they
 * were missing (ADR-068): to sign in with Google, so that the progress is kept. It is the
 * main button of its screen and can be passed with "Not now"; nobody needs an account.
 *
 * The question decides two things and nothing else: the level the first puzzles are drawn
 * around, and whether the rules of the game are the first lessons. It is kept with the
 * person's progress and is not part of the daily count.
 *
 * The tour shows the app; it does not teach chess. Its position is a real puzzle from the
 * pack and says no more than the app's own mate-in-one exercise does; the board and the
 * chess library decide what is right. Nothing in the tour is recorded as practice.
 */
import { useEffect, useRef, useState } from 'react';
import { applyUci, fenOf, isCheckmate, isLegalUci, positionFromFen, type Uci } from '../chess/rules';
import { setMeta, type TrainerDB } from '../db/db';
import { LEVEL_START_KEY, LEVEL_STARTS } from '../metrics/metrics';
import { Board } from '../ui/Board';
import { AFTER_SIGN_IN_KEY, probeStorage } from './device';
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
      <p className="welcome-name"><AppMark />Chess Trainer</p>
      {/* What the app does for a person, in one sentence and three words (ADR-069): the owner wanted the
          first screen to say why, not what is inside. The part that is the promise is in the look's colour. */}
      <h1 className="welcome-head">Get better at chess in <span>ten minutes a day.</span></h1>
      <p className="lede">One idea a day, positions at your level, and practice built from your own games.</p>
      <div className="welcome-board" aria-hidden>
        <Board fen={TOUR_POSITION.fen} orientation="white" movable={null} label="A position from the practice" />
      </div>
      <ul className="welcome-three">
        <li className="is-learn"><span aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2z" /><path d="M12 6v14" /></svg></span><strong>Learn</strong>a short lesson</li>
        <li className="is-practise"><span aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /></svg></span><strong>Practise</strong>at your level</li>
        <li className="is-improve"><span aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 18l5-6 4 3 7-9" /><path d="M15 6h5v5" /></svg></span><strong>Improve</strong>in your real games</li>
      </ul>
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

function Dots({ at, of }: { at: number; of: number }) {
  return (
    <span className="tour-dots" role="img" aria-label={`Step ${at} of ${of}`}>
      {Array.from({ length: of }, (_, i) => <span key={i} className={i < at ? 'is-on' : ''} />)}
    </span>
  );
}

/** The three answers to "How much chess have you played?", each with what follows from it. */
const PLAYED = [
  { id: 'new', start: LEVEL_STARTS.new, name: 'None, or almost none', what: 'The rules come first: you learn them by moving the pieces.' },
  { id: 'rules', start: LEVEL_STARTS.rules, name: 'I know how the pieces move', what: 'The first positions are easy ones.' },
  { id: 'often', start: LEVEL_STARTS.often, name: 'I play often', what: 'The first positions are harder.' },
] as const;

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
export function Tour({ db, service, onDone }: { db: TrainerDB; service: AccountService; onDone: () => void }) {
  const [step, setStep] = useState<2 | 3 | 4>(2);
  // The question follows the position on the same counted step (the daily count knows four steps; ADR-066).
  const [asking, setAsking] = useState(false);
  // Someone new to chess is not asked about Chess.com: the tour ends a screen earlier.
  const [newToChess, setNewToChess] = useState(false);
  useEffect(() => {
    setTourStep(step);
    // A step starts at its top, wherever the screen before it had been scrolled to.
    window.scrollTo(0, 0);
  }, [step, asking]);
  /** The heading of a step takes the focus when the step appears. */
  const dayHeading = useRef<HTMLHeadingElement>(null);
  const askHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (step === 3) dayHeading.current?.focus();
    if (step === 2 && asking) askHeading.current?.focus();
  }, [step, asking]);
  // The last counted step has two screens: signing in, then Chess.com.
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const keepHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (step === 4 && !asked) keepHeading.current?.focus();
  }, [step, asked]);
  const signIn = () => {
    setBusy(true);
    setFailed(null);
    // Once the account is open the app asks about Chess.com in the tour's place (the page may be left for Google's on the way).
    try {
      if (newToChess) localStorage.removeItem(AFTER_SIGN_IN_KEY);
      else localStorage.setItem(AFTER_SIGN_IN_KEY, 'chesscom');
    } catch {
      // Storage refused: Chess.com is then asked for on the Account page only.
    }
    service.signIn().catch((e: Error) => setFailed(e.message || 'Sign-in did not finish.')).finally(() => setBusy(false));
  };
  const notNow = () => {
    try {
      localStorage.removeItem(AFTER_SIGN_IN_KEY);
    } catch {
      // Nothing to take back.
    }
    if (newToChess) finish();
    else setAsked(true);
  };
  const choose = (p: (typeof PLAYED)[number]) => {
    void setMeta(db, LEVEL_START_KEY, p.start);
    setNewToChess(p.id === 'new');
    setStep(3);
  };
  const finish = () => {
    setTourStep(4);
    onDone();
  };
  return (
    <div className="page onboard tour" data-testid="tour-step" data-step={step} data-asking={step === 2 && asking}>
      <div className="tour-top">
        <Dots at={step === 2 ? (asking ? 2 : 1) : step === 3 ? 3 : asked ? 5 : 4} of={newToChess ? 4 : 5} />
        <button className="link quiet-link" data-testid="tour-skip" onClick={onDone}>Skip</button>
      </div>
      <div className="tour-body" key={`${step}${asking ? 'q' : ''}${asked ? 'c' : ''}`}>
        {step === 2 && !asking && <Position onNext={() => setAsking(true)} />}
        {step === 2 && asking && (
          <>
            <h1 ref={askHeading} tabIndex={-1}>How much chess have you played?</h1>
            <div className="tour-choices">
              {PLAYED.map((p) => (
                <button key={p.id} className="tour-choice" data-testid={`tour-played-${p.id}`} onClick={() => choose(p)}>
                  <strong>{p.name}</strong><span className="muted">{p.what}</span>
                </button>
              ))}
            </div>
          </>
        )}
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
        {step === 4 && !asked && (
          <>
            <h1 ref={keepHeading} tabIndex={-1}>Keep your progress</h1>
            <p className="lede">Sign in with Google and it is saved to your account, on any phone or computer.</p>
            <p className="muted">Without an account it stays on this device only, and a browser can clear it.</p>
            {failed && <p className="note is-error" role="alert" data-testid="sign-in-error">{failed}</p>}
            <div className="tour-actions">
              <button className="primary big" data-testid="tour-sign-in" disabled={busy} onClick={signIn}>Continue with Google</button>
              <button className="link quiet-link" data-testid="tour-sign-in-later" disabled={busy} onClick={notNow}>Not now</button>
            </div>
          </>
        )}
        {step === 4 && asked && <LinkChessCom db={db} onDone={finish} skipLabel="I don’t play on Chess.com" heading="Play on Chess.com?" lede="Positions from your games are added to practice." />}
      </div>
    </div>
  );
}
