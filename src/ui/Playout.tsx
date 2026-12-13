/**
 * "Play it out" (ADR-086): six of his moves from a position of his own game, every one checked
 * for safety. The rules and the choice of positions are in src/games/playout.ts.
 *
 * Feedback, as argued to the owner: a safe move fills a dot and nothing else (frequent feedback
 * is leaned on, and gone in a game); a move that loses material stops the run on the reply that
 * wins it, with one line naming the look that would have caught it; then one try at a safe
 * move in the same position, and the engine's own choice either way.
 */
import { type ReactElement, useEffect, useMemo, useRef, useState } from 'react';
import { useDb, useFocusMode, useLearner } from '../app/store';
import { useArmed, useScreenChange } from '../app/tapGuard';
import { ucisOfSanLine } from '../chess/line';
import { applyUci, fenAfter, fenOf, isLegalUci, positionFromFen, sameMove, sanOf } from '../chess/rules';
import { recordAttempt } from '../db/db';
import type { Attempt } from '../db/types';
import { linesFor } from '../engine/interactive';
import {
  fenAtPly, isPlayoutId, levelOf, type Level, parsePlayoutId, PLAYOUT_MOVES, PLAYOUT_NODES, PLAYOUT_VERSION, playoutAttempts, playoutItems,
  type PlayoutItem, type SearchLine, startOf, startPly, stopWords, type Verdict, verdictFromGame, verdictFromSearch,
} from '../games/playout';
import type { GameRecord } from '../games/types';
import { Board } from './Board';
import { Ask, shortDate, useItem } from './Stage';

const SIDE = { white: 'White', black: 'Black' } as const;
const moveNo = (ply: number) => Math.floor(ply / 2) + 1;
const SEARCH_MS = 12_000;

interface Stop {
  /** The position he moved in, his move, and the position after it. */
  fen: string;
  uci: string;
  after: string;
  words: ReturnType<typeof stopWords>;
  /** The engine's choice in `fen`, when it answered. */
  best: string | null;
  /** Their first move in reply, played out on the board a moment after his. */
  reply: string | null;
}

type Phase = 'play' | 'stopped' | 'retry' | 'retried' | 'passed' | 'no-engine';

/** One run. `start` is the ply the run begins at; `timed` shows his seconds on each move. */
export function PlayoutDrill({ item, game, start, level, sessionId, context, onRecorded, onDone }: {
  item: PlayoutItem; game: GameRecord; start: number; level: Level; sessionId: string | null; context: 'apply' | 'review';
  onRecorded?: (a: Attempt) => void; onDone: () => void;
}) {
  const db = useDb();
  useFocusMode();
  const stage = useItem(onDone);
  const me = game.color;
  const startFen = useMemo(() => fenAtPly(game, start), [game, start]);
  const [fen, setFen] = useState(startFen);
  const [lastMove, setLastMove] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [safe, setSafe] = useState(0);
  const [phase, setPhase] = useState<Phase>('play');
  const [stop, setStop] = useState<Stop | null>(null);
  const [retry, setRetry] = useState<{ uci: string; safe: boolean | null; text: string } | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [secs, setSecs] = useState(0);
  const [captured, setCaptured] = useState(false);
  useScreenChange(`${item.id}|${phase}`);
  const armed = useArmed();
  const following = useRef(true);
  const mine = useRef(0);
  const played = useRef<string[]>([]);
  const began = useRef(Date.now());
  const moveBegan = useRef(Date.now());
  const recorded = useRef(false);
  const searches = useRef(new Map<string, Promise<SearchLine | null>>());
  const timed = level === 'far';

  /** The engine's best line for the side to move, asked once per position. */
  const search = (f: string): Promise<SearchLine | null> => {
    let job = searches.current.get(f);
    if (!job) {
      job = linesFor(f, PLAYOUT_NODES, 1, SEARCH_MS).then((ls) => (ls?.[0] ? { wp: ls[0].wp, pv: ls[0].pv, mate: ls[0].mate } : null));
      searches.current.set(f, job);
    }
    return job;
  };
  // The position on the board is searched while he thinks: the answer is there when he moves.
  useEffect(() => {
    // Only his own positions: the opponent's are searched when he has left the game's moves.
    if (phase === 'play' && positionFromFen(fen).turn === me) void search(fen);
    moveBegan.current = Date.now();
    setSecs(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, phase]);
  useEffect(() => {
    if (!timed || phase !== 'play') return;
    const t = setInterval(() => setSecs(Math.floor((Date.now() - moveBegan.current) / 1000)), 1000);
    return () => clearInterval(t);
  }, [timed, phase, fen]);

  async function record(outcome: Attempt['outcome'], themes: string[]) {
    if (recorded.current) return;
    recorded.current = true;
    const a = await recordAttempt(db, {
      sessionId, context, exerciseId: item.id, exerciseKind: 'playout', contentVersion: PLAYOUT_VERSION, conceptId: 'safety.threat-scan',
      themes: ['playout', item.kind, `start:${start}`, `level:${level}`, ...(timed ? ['timed'] : []), ...themes],
      rating: null, ts: Date.now(), elapsedMs: Date.now() - began.current, firstMove: played.current[0] ?? null, played: played.current,
      mistakes: outcome === 'fail' ? 1 : 0, hints: 0, outcome, acceptedAlternative: false,
    });
    onRecorded?.(a);
  }

  /** Whether `uci` in `f` (his move number `k` of the run) loses material, and the reply that shows it. */
  async function judge(f: string, uci: string, onGame: boolean, ply: number): Promise<{ verdict: Verdict; reply: string[]; engine: boolean } | null> {
    const after = fenAfter(f, [uci]);
    if (onGame) {
      const v = verdictFromGame(game, ply);
      if (v) {
        if (!v.unsafe) return { verdict: v, reply: [], engine: false };
        const e = game.analysis?.events.find((x) => x.ply === ply);
        let reply: string[] = [];
        try {
          reply = e?.refutation ? ucisOfSanLine(after, e.refutation) : [];
        } catch {
          reply = [];
        }
        if (!reply.length) reply = (await search(after))?.pv ?? [];
        return { verdict: v, reply, engine: false };
      }
    }
    const best = await search(f);
    if (!best) return null;
    const afterPos = positionFromFen(after);
    const reply = afterPos.isEnd() ? null : await search(after);
    if (!afterPos.isEnd() && !reply) return null;
    return { verdict: verdictFromSearch(f, uci, best, reply), reply: reply?.pv ?? [], engine: true };
  }

  async function onMove(uci: string) {
    if (busy || phase !== 'play') return;
    setBusy(true);
    const before = fen;
    const pos = positionFromFen(before);
    const ply = start + 2 * mine.current;
    const gameMove = game.moves[ply];
    const onGame = following.current && !!gameMove && sameMove(pos, uci, gameMove);
    const after = fenAfter(before, [uci]);
    played.current.push(uci);
    setFen(after);
    setLastMove(uci);
    const j = await judge(before, uci, onGame, ply);
    if (!j) {
      setPhase('no-engine');
      setBusy(false);
      return void record('skipped', ['no-engine', `safe:${mine.current}`]);
    }
    if (j.verdict.unsafe) {
      const best = (await search(before))?.pv[0] ?? (onGame ? game.analysis?.events.find((x) => x.ply === ply)?.best ?? null : null);
      const words = stopWords(before, uci, j.reply, j.verdict);
      const replyUci = j.reply[0] && isLegalUci(positionFromFen(after), j.reply[0]) ? j.reply[0] : null;
      setStop({ fen: before, uci, after, words, best, reply: replyUci });
      // The reply that wins the material is played out before anything is said about it.
      setTimeout(() => setCaptured(true), 600);
      setPhase('stopped');
      setBusy(false);
      return void record('fail', [`stopped:${mine.current + 1}`, `check:${words.kind}`, onGame ? 'as-in-game' : 'own-line']);
    }
    mine.current++;
    setSafe(mine.current);
    const afterPos = positionFromFen(after);
    if (mine.current >= PLAYOUT_MOVES || afterPos.isEnd()) {
      setPhase('passed');
      setBusy(false);
      return void record('success', ['passed']);
    }
    // His opponent: the game's own move while he follows the game, the engine's after that.
    let reply: string | null = null;
    if (onGame && game.moves[ply + 1]) reply = game.moves[ply + 1]!;
    else {
      following.current = false;
      reply = (await search(after))?.pv[0] ?? null;
    }
    if (!onGame) following.current = false;
    if (!reply) {
      setPhase('no-engine');
      setBusy(false);
      return void record('skipped', ['no-engine', `safe:${mine.current}`]);
    }
    await new Promise((r) => setTimeout(r, 380));
    const next = fenOf(applyUci(afterPos, reply));
    played.current.push(reply);
    setFen(next);
    setLastMove(reply);
    setBusy(false);
    if (positionFromFen(next).isEnd()) {
      setPhase('passed');
      void record('success', ['passed']);
    }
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
    const ply = start + 2 * mine.current;
    const onGame = following.current && !!game.moves[ply] && sameMove(positionFromFen(stop.fen), uci, game.moves[ply]!);
    const j = await judge(stop.fen, uci, onGame, ply);
    const san = sanOf(positionFromFen(stop.fen), uci);
    if (!j) setRetry({ uci, safe: null, text: `${san}: the engine on this device did not answer in time, so it could not be checked.` });
    else if (j.verdict.unsafe) setRetry({ uci, safe: false, text: `${san} loses material too: ${stopWords(stop.fen, uci, j.reply, j.verdict).what}` });
    else setRetry({ uci, safe: true, text: `${san} is safe.` });
    setPhase('retried');
    setBusy(false);
  }

  const bestSan = stop?.best ? (() => {
    try {
      return sanOf(positionFromFen(stop.fen), stop.best!);
    } catch {
      return null;
    }
  })() : null;
  const movable = (phase === 'play' || phase === 'retry') && !busy ? me : null;
  const shownCapture = phase === 'stopped' && !!stop?.reply && captured;
  const boardFen = phase === 'stopped' && stop ? (shownCapture ? fenAfter(stop.after, [stop.reply!]) : stop.after) : phase === 'retried' && stop ? stop.fen : fen;
  const arrows = phase === 'retried' && stop && retry
    ? [{ uci: retry.uci, who: 'you' as const }, ...(stop.best && !sameMove(positionFromFen(stop.fen), stop.best, retry.uci) ? [{ uci: stop.best, who: 'best' as const }] : [])]
    : undefined;
  return (
    <section className="puzzle playout" data-testid="playout" data-id={item.id} data-phase={phase} data-safe={safe} data-start={start} data-kind={item.kind} data-fen={fen}>
      <Board
        fen={boardFen} orientation={me} movable={movable} resetKey={resetKey}
        lastMove={phase === 'stopped' && stop ? (shownCapture ? stop.reply : stop.uci) : phase === 'retried' ? null : lastMove}
        onMove={(u) => void (phase === 'retry' ? onRetry(u) : onMove(u))}
        rings={phase === 'stopped' && (captured || !stop?.reply) && stop?.words.ring ? [stop.words.ring] : undefined}
        arrows={arrows}
        flash={phase === 'passed' ? `right:${item.id}` : phase === 'stopped' ? `wrong:${item.id}` : null}
      />
      <div className="say" aria-live="polite">
        {(phase === 'play') && (
          <Ask
            title={`${SIDE[me]} to move`}
            meta={<>
              Your {game.timeClass === 'blitz' ? '5-minute' : '10-minute'} game, {shortDate(game.date)}, from move {moveNo(start)}. Play {PLAYOUT_MOVES} moves as you would in the game.
              {' '}<span className="run-dots playout-dots" data-testid="playout-dots" data-done={safe} aria-label={`${safe} of ${PLAYOUT_MOVES} safe`}>
                <span className="run-dots-row" aria-hidden="true">{Array.from({ length: PLAYOUT_MOVES }, (_, k) => <i key={k} className={k < safe ? 'is-done' : k === safe ? 'is-now' : ''} />)}</span>
              </span>
              {timed && <span className="playout-secs" data-testid="playout-secs"> {secs} s</span>}
            </>}
          />
        )}
        {phase === 'retry' && <Ask title="Find a safe move here" meta="One try. Then the engine shows its own choice." />}
        {phase === 'stopped' && stop && (captured || !stop.reply) && (
          <div className="verdict wrong" data-testid="playout-stop" data-check={stop.words.kind}>
            <strong>{stop.words.what}</strong>
            <p data-testid="playout-check">{stop.words.check}</p>
            <p className="muted">{safe} of {PLAYOUT_MOVES} moves were safe before this one.</p>
          </div>
        )}
        {phase === 'retried' && retry && (
          <div className={`verdict ${retry.safe ? 'right' : 'neutral'}`} data-testid="playout-retry" data-safe={String(retry.safe)}>
            <strong>{retry.text}</strong>
            {bestSan && stop && !sameMove(positionFromFen(stop.fen), stop.best!, retry.uci) && <p>The engine’s choice: {bestSan}.</p>}
            <p className="muted">This position comes back in your review, from a move earlier.</p>
          </div>
        )}
        {phase === 'passed' && (
          <div className="verdict right" data-testid="playout-passed">
            <strong>{safe >= PLAYOUT_MOVES ? `${PLAYOUT_MOVES} safe moves.` : 'Every move was safe.'}</strong>
            <p>{item.kind === 'loss' ? `In the game, move ${moveNo(item.anchorPly)} lost material here.` : 'Nothing was lost in this stretch of the game either.'}</p>
          </div>
        )}
        {phase === 'no-engine' && (
          <div className="verdict neutral" data-testid="playout-no-engine">
            <strong>The engine on this device did not answer in time, so this run stops here.</strong>
            <p className="muted">It isn’t counted.</p>
          </div>
        )}
      </div>
      <div className="actions dock">
        {phase === 'stopped' && <button className="primary" data-testid="playout-try" disabled={!armed} onClick={startRetry}>Find a safe move</button>}
        {(phase === 'retried' || phase === 'passed' || phase === 'no-engine') && (
          <button className="primary" data-testid="playout-next" disabled={!armed} onClick={stage.next}>{stage.nextLabel ?? 'Next'}</button>
        )}
      </div>
    </section>
  );
}

/** A run that came back in review: the same position, starting one move earlier than the last time. */
export function PlayoutReview({ itemId, games, sessionId, onRecorded, onDone, onGone }: {
  itemId: string; games: GameRecord[]; sessionId: string | null; onRecorded?: (a: Attempt) => void; onDone: () => void; onGone: () => ReactElement;
}) {
  const learner = useLearner();
  const held = useRef<{ item: PlayoutItem; game: GameRecord; start: number; level: Level } | null | undefined>(undefined);
  if (held.current === undefined && learner.ready) {
    const p = isPlayoutId(itemId) ? parsePlayoutId(itemId) : null;
    const game = p ? games.find((g) => g.id === p.gameId) : undefined;
    const item = game ? playoutItems([game]).find((i) => i.id === itemId) : undefined;
    if (!game || !item) held.current = null;
    else {
      const mine = playoutAttempts(learner.attempts).filter((a) => a.exerciseId === itemId).sort((a, b) => b.ts - a.ts);
      const level = levelOf(learner.attempts);
      held.current = { item, game, level, start: startPly(item, level, itemId, mine[0] ? startOf(mine[0]) : null) };
    }
  }
  if (held.current === undefined) return <p className="muted">Loading</p>;
  if (held.current === null) return onGone();
  const h = held.current;
  return <PlayoutDrill item={h.item} game={h.game} start={h.start} level={h.level} sessionId={sessionId} context="review" onRecorded={onRecorded} onDone={onDone} />;
}
