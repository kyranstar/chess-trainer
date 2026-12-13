/**
 * "Play the opening" (ADR-087): from move 1 through his repertoire and four of his moves past
 * it, every move judged by the big-error rule of his games. The rules, the lines and where the
 * other side's moves come from are in src/openings/run.ts.
 *
 * Feedback, as argued to the owner: a move that is not a big error gets nothing but the reply
 * (and, inside his repertoire, his own move shown small when he played another); a big error is
 * answered on the board by the reply that punishes it, then one try in the same position, then
 * the engine's choice, which he can add to his repertoire. Nothing else is said.
 */
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { useDb, useFocusMode, useLearner } from '../app/store';
import { useArmed, useScreenChange } from '../app/tapGuard';
import { ucisOfSanLine } from '../chess/line';
import { applyUci, fenAfter, fenOf, isLegalUci, positionFromFen, positionKey, sameMove, sanOf } from '../chess/rules';
import { recordAttempt } from '../db/db';
import type { Attempt } from '../db/types';
import { linesFor } from '../engine/interactive';
import { PLAYOUT_NODES } from '../games/playout';
import type { GameRecord } from '../games/types';
import { putByHand, refreshRepertoire } from '../openings/auto';
import { classifyMove, drillId, makeEntry, type OpeningBook, type RepertoireEntry, type Side, START_FEN } from '../openings/repertoire';
import {
  bandsFrom, bigErrorAt, bookLoss, entryAt, followsGame, isBig, MAX_MY_MOVES, movesText, opponentMove, ORUN_VERSION, orunId, parseOrunId,
  PAST_REPERTOIRE, type Script, searchLoss,
} from '../openings/run';
import { Board } from './Board';
import { Ask, useItem } from './Stage';

const SIDE = { white: 'White', black: 'Black' } as const;
const SEARCH_MS = 12_000;
type Line = { wp: number; pv: string[] };
type Phase = 'play' | 'stopped' | 'retry' | 'retried' | 'passed' | 'no-engine';

interface Stop {
  fen: string;
  uci: string;
  after: string;
  /** The moves before his, for the id and the path of an added move. */
  before: string[];
  reply: string | null;
  text: string;
  best: string | null;
  entry: RepertoireEntry | null;
}

/** One run. `book` may be null (then every judgement is the engine's). */
export function OpeningRun({ side, script, seed, book, band, entries, games, sessionId, context, onRecorded, onDone }: {
  side: Side; script: Script; seed: string; book: OpeningBook | null; band: number; entries: RepertoireEntry[]; games: GameRecord[];
  sessionId: string | null; context: 'apply' | 'review'; onRecorded?: (a: Attempt) => void; onDone: () => void;
}) {
  const db = useDb();
  useFocusMode();
  const stage = useItem(onDone);
  const bands = bandsFrom(book, band);
  const game = script.kind === 'game' ? games.find((g) => g.id === script.gameId) : undefined;
  const [fen, setFen] = useState(START_FEN);
  const [lastMove, setLastMove] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [past, setPast] = useState(0);
  const [phase, setPhase] = useState<Phase>('play');
  const [stop, setStop] = useState<Stop | null>(null);
  const [captured, setCaptured] = useState(false);
  const [aside, setAside] = useState<string | null>(null);
  const [retry, setRetry] = useState<{ uci: string; text: string; ok: boolean | null } | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  useScreenChange(`orun|${phase}`);
  const armed = useArmed();
  const played = useRef<string[]>([]);
  const mine = useRef(0);
  const pastRef = useRef(0);
  const began = useRef(Date.now());
  const recorded = useRef(false);
  const started = useRef(false);
  const searches = useRef(new Map<string, Promise<Line | null>>());

  const search = (f: string): Promise<Line | null> => {
    let job = searches.current.get(f);
    if (!job) {
      job = linesFor(f, PLAYOUT_NODES, 1, SEARCH_MS).then((ls) => (ls?.[0] ? { wp: ls[0].wp, pv: ls[0].pv } : null));
      searches.current.set(f, job);
    }
    return job;
  };

  async function record(outcome: Attempt['outcome'], line: string[], themes: string[]) {
    if (recorded.current) return;
    recorded.current = true;
    const a = await recordAttempt(db, {
      sessionId, context, exerciseId: orunId(side, line), exerciseKind: 'opening-run', contentVersion: ORUN_VERSION, conceptId: null,
      themes: ['opening-run', `source:${script.kind}`, ...(script.kind === 'game' ? [`game:${script.gameId}`] : []), `mine:${mine.current}`, `past:${pastRef.current}`, ...themes],
      rating: null, ts: Date.now(), elapsedMs: Date.now() - began.current, firstMove: played.current[side === 'white' ? 0 : 1] ?? null, played: played.current.slice(),
      mistakes: outcome === 'fail' ? 1 : 0, hints: 0, outcome, acceptedAlternative: false,
    });
    onRecorded?.(a);
  }

  /** A repertoire move recalled (or not) inside the run: the review schedule of that move. */
  function recall(entry: RepertoireEntry, uci: string, ok: boolean) {
    const alt = ok || !book ? null : classifyMove(book, entry.positionKey, uci, bands).verdict;
    void recordAttempt(db, {
      sessionId, context, exerciseId: drillId(entry), exerciseKind: 'opening', contentVersion: `repertoire@${entry.updatedAt}`, conceptId: null,
      themes: ['in-run'], rating: null, ts: Date.now(), elapsedMs: 0, firstMove: uci, played: [uci], mistakes: ok ? 0 : 1, hints: 0,
      outcome: ok ? 'success' : 'fail', acceptedAlternative: false, ...(alt ? { altVerdict: alt } : {}),
    });
  }

  /** Whether `uci` after `before` is a big error, and the reply that shows it; null when the engine did not answer. */
  async function judge(f: string, uci: string, before: string[]): Promise<{ big: boolean; reply: string[] } | null> {
    const after = fenAfter(f, [uci]);
    const replyLine = async () => (positionFromFen(after).isEnd() ? [] : (await search(after))?.pv ?? []);
    if (game && followsGame(game, before, uci)) {
      const ply = before.length;
      if (!bigErrorAt(game, ply)) return { big: false, reply: [] };
      const e = game.analysis?.events.find((x) => x.ply === ply);
      let reply: string[] = [];
      try {
        reply = e?.refutation ? ucisOfSanLine(after, e.refutation) : [];
      } catch {
        reply = [];
      }
      return { big: true, reply: reply.length ? reply : await replyLine() };
    }
    const fromBook = bookLoss(book, f, uci);
    if (fromBook !== null) return { big: isBig(fromBook), reply: isBig(fromBook) ? await replyLine() : [] };
    const best = await search(f);
    if (!best) return null;
    const afterPos = positionFromFen(after);
    const reply = afterPos.isEnd() ? null : await search(after);
    if (!afterPos.isEnd() && !reply) return null;
    return { big: isBig(searchLoss(f, uci, best, reply)), reply: reply?.pv ?? [] };
  }

  /** The best move in `f`: the statistics' engine choice, else the phone's search. */
  async function bestIn(f: string): Promise<string | null> {
    const data = book?.positions[positionKey(f)];
    if (data?.bestSan) {
      try {
        const u = ucisOfSanLine(f, data.bestSan)[0];
        if (u) return u;
      } catch {
        // fall through to the search
      }
    }
    return (await search(f))?.pv[0] ?? null;
  }

  /** The other side's move; false when nothing answered. */
  async function answer(): Promise<boolean> {
    const f = fenOf(played.current.reduce((p, u) => applyUci(p, u), positionFromFen(START_FEN)));
    const u = opponentMove(book, bands, script, played.current, seed) ?? (await search(f))?.pv[0] ?? null;
    if (!u || !isLegalUci(positionFromFen(f), u)) return false;
    await new Promise((r) => setTimeout(r, 380));
    played.current.push(u);
    const next = fenAfter(f, [u]);
    setFen(next);
    setLastMove(u);
    if (positionFromFen(next).isEnd()) {
      setPhase('passed');
      void record('success', played.current.slice(), ['passed', 'game-end']);
    }
    return true;
  }

  // As Black, the run opens with White's first move.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (side === 'black') {
      setBusy(true);
      void answer().then((ok) => {
        if (!ok) setPhase('no-engine');
        setBusy(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Past the repertoire, his position is searched while he thinks.
  useEffect(() => {
    if (phase === 'play' && positionFromFen(fen).turn === side && !entryAt(entries, side, fen) && !book?.positions[positionKey(fen)]) void search(fen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, phase]);

  async function onMove(uci: string) {
    if (busy || phase !== 'play') return;
    setBusy(true);
    const before = fen;
    const line = played.current.slice();
    const pos = positionFromFen(before);
    const entry = entryAt(entries, side, before);
    const after = fenAfter(before, [uci]);
    played.current.push(uci);
    setFen(after);
    setLastMove(uci);
    setAside(null);
    if (entry && sameMove(pos, uci, entry.uci)) {
      recall(entry, uci, true);
      mine.current++;
    } else {
      const j = await judge(before, uci, line);
      if (!j) {
        setPhase('no-engine');
        setBusy(false);
        return void record('skipped', line, ['no-engine']);
      }
      if (entry) recall(entry, uci, false);
      if (j.big) {
        const reply = j.reply[0] && isLegalUci(positionFromFen(after), j.reply[0]) ? j.reply[0] : null;
        const best = await bestIn(before);
        setStop({ fen: before, uci, after, before: line, reply, text: movesText(reply ? [uci, reply] : [uci], line.length, before), best, entry });
        setTimeout(() => setCaptured(true), 600);
        setPhase('stopped');
        setBusy(false);
        return void record('fail', line, [`stopped:${Math.floor(line.length / 2) + 1}`, entry ? 'in-repertoire' : 'past-repertoire']);
      }
      if (entry) setAside(`Your repertoire: ${entry.san}`);
      mine.current++;
      pastRef.current++;
      setPast(pastRef.current);
    }
    if (pastRef.current >= PAST_REPERTOIRE || mine.current >= MAX_MY_MOVES || positionFromFen(after).isEnd()) {
      setPhase('passed');
      setBusy(false);
      return void record('success', played.current.slice(), ['passed']);
    }
    if (!(await answer())) {
      setPhase('no-engine');
      setBusy(false);
      return void record('skipped', played.current.slice(), ['no-engine']);
    }
    setBusy(false);
  }

  function startRetry() {
    if (!stop) return;
    setPhase('retry');
    setFen(stop.fen);
    setLastMove(null);
    setResetKey((k) => k + 1);
  }

  async function onRetry(uci: string) {
    if (!stop || phase !== 'retry' || busy) return;
    setBusy(true);
    setFen(fenAfter(stop.fen, [uci]));
    setLastMove(uci);
    const san = sanOf(positionFromFen(stop.fen), uci);
    const j = await judge(stop.fen, uci, stop.before);
    if (!j) setRetry({ uci, ok: null, text: `${san}: the engine on this device did not answer in time.` });
    else if (j.big) {
      const r = j.reply[0] && isLegalUci(positionFromFen(fenAfter(stop.fen, [uci])), j.reply[0]) ? j.reply[0] : null;
      setRetry({ uci, ok: false, text: `${movesText(r ? [uci, r] : [uci], stop.before.length, stop.fen)}: a big error too.` });
    } else setRetry({ uci, ok: true, text: `${san}: no big error.` });
    setPhase('retried');
    setBusy(false);
  }

  async function add() {
    if (!stop?.best) return;
    const path: string[] = [];
    let p = positionFromFen(START_FEN);
    for (const u of stop.before) {
      path.push(sanOf(p, u));
      p = applyUci(p, u);
    }
    const e = makeEntry(side, stop.fen, path, stop.best, Date.now());
    await putByHand(db, [e]);
    setAdded(e.san);
    void refreshRepertoire(db);
  }

  const san = (f: string, u: string | null) => {
    if (!u) return null;
    try {
      return sanOf(positionFromFen(f), u);
    } catch {
      return null;
    }
  };
  const bestSan = stop ? san(stop.fen, stop.best) : null;
  const shownCapture = phase === 'stopped' && !!stop?.reply && captured;
  const boardFen = phase === 'stopped' && stop ? (shownCapture ? fenAfter(stop.after, [stop.reply!]) : stop.after) : phase === 'retried' && stop ? stop.fen : fen;
  const arrows = phase === 'retried' && stop && retry
    ? [{ uci: retry.uci, who: 'you' as const }, ...(stop.best && !sameMove(positionFromFen(stop.fen), stop.best, retry.uci) ? [{ uci: stop.best, who: 'best' as const }] : [])]
    : undefined;
  const movable = (phase === 'play' || phase === 'retry') && !busy ? side : null;
  return (
    <section className="puzzle playout opening-run" data-testid="opening-run" data-phase={phase} data-past={past} data-source={script.kind} data-fen={fen}>
      <Board
        fen={boardFen} orientation={side} movable={movable} resetKey={resetKey}
        lastMove={phase === 'stopped' && stop ? (shownCapture ? stop.reply : stop.uci) : phase === 'retried' ? null : lastMove}
        onMove={(u) => void (phase === 'retry' ? onRetry(u) : onMove(u))}
        arrows={arrows}
        flash={phase === 'passed' ? `right:orun` : phase === 'stopped' ? `wrong:orun` : null}
      />
      <div className="say" aria-live="polite">
        {phase === 'play' && (
          <Ask
            title={`${SIDE[side]} to move`}
            meta={<>
              <span className="run-dots playout-dots" data-testid="orun-dots" data-done={past} aria-label={`${past} of ${PAST_REPERTOIRE} past your repertoire`}>
                <span className="run-dots-row" aria-hidden="true">{Array.from({ length: PAST_REPERTOIRE }, (_, k) => <i key={k} className={k < past ? 'is-done' : ''} />)}</span>
              </span>
              {aside && <span className="muted" data-testid="orun-aside"> {aside}</span>}
            </>}
          />
        )}
        {phase === 'retry' && <Ask title="Find a better move" meta="One try." />}
        {phase === 'stopped' && stop && (captured || !stop.reply) && (
          <div className="verdict wrong" data-testid="orun-stop">
            <strong>{stop.text}</strong>
          </div>
        )}
        {phase === 'retried' && retry && stop && (
          <div className={`verdict ${retry.ok ? 'right' : 'neutral'}`} data-testid="orun-retry" data-ok={String(retry.ok)}>
            <strong>{retry.text}</strong>
            {bestSan && !sameMove(positionFromFen(stop.fen), stop.best!, retry.uci) && <p>The engine’s choice: {bestSan}.</p>}
            {stop.entry && <p>Your repertoire move: {stop.entry.san}.</p>}
            {added && <p data-testid="orun-added">{added} is now your move here.</p>}
          </div>
        )}
        {phase === 'passed' && (
          <div className="verdict right" data-testid="orun-passed">
            <strong>{past >= PAST_REPERTOIRE ? `No big error in ${PAST_REPERTOIRE} moves past your repertoire.` : 'No big error.'}</strong>
          </div>
        )}
        {phase === 'no-engine' && (
          <div className="verdict neutral" data-testid="orun-no-engine">
            <strong>The engine on this device did not answer in time, so this run stops here.</strong>
            <p className="muted">It isn’t counted.</p>
          </div>
        )}
      </div>
      <div className="actions dock">
        {phase === 'stopped' && <button className="primary" data-testid="orun-try" disabled={!armed} onClick={startRetry}>Find a better move</button>}
        {phase === 'retried' && stop && !stop.entry && bestSan && !added && (
          <button data-testid="orun-add" disabled={!armed} onClick={() => void add()}>Add {bestSan} to my repertoire</button>
        )}
        {(phase === 'retried' || phase === 'passed' || phase === 'no-engine') && (
          <button className="primary" data-testid="orun-next" disabled={!armed} onClick={stage.next}>{stage.nextLabel ?? 'Next'}</button>
        )}
      </div>
    </section>
  );
}

/** A run that went wrong, back in review: the other side replays its moves up to the error. */
export function OpeningRunReview({ itemId, games, book, band, entries, sessionId, onRecorded, onDone, onGone }: {
  itemId: string; games: GameRecord[]; book: OpeningBook | null; band: number; entries: RepertoireEntry[]; sessionId: string | null;
  onRecorded?: (a: Attempt) => void; onDone: () => void; onGone: () => ReactElement;
}) {
  const learner = useLearner();
  const p = parseOrunId(itemId);
  if (!learner.ready) return <p className="muted">Loading</p>;
  if (!p) return onGone();
  return <OpeningRun side={p.side} script={{ kind: 'review', moves: p.line }} seed={itemId} book={book} band={band} entries={entries} games={games} sessionId={sessionId} context="review" onRecorded={onRecorded} onDone={onDone} />;
}
