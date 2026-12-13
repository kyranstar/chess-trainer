// @vitest-environment jsdom
/**
 * The play-out screen end to end with the engine, the database and the board stood in:
 * following the game, the stop on a losing move, the one try after it, and a clean run.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isLegalUci, positionFromFen } from '../chess/rules';
import type { Attempt } from '../db/types';
import { fenAtPly, type PlayoutItem } from '../games/playout';
import type { GameEvent, GameRecord } from '../games/types';

const recorded: Partial<Attempt>[] = [];
const searched: string[] = [];
let engine: (fen: string) => { wp: number; pv: string[]; mate: number | null } | null = () => null;

vi.mock('../app/store', () => ({ useDb: () => ({}), useFocusMode: () => undefined, useLearner: () => ({ ready: true, attempts: [] }) }));
vi.mock('../app/tapGuard', () => ({ useArmed: () => true, useScreenChange: () => undefined }));
vi.mock('../db/db', () => ({ recordAttempt: async (_db: unknown, a: Partial<Attempt>) => { recorded.push(a); return a; } }));
vi.mock('../engine/interactive', () => ({
  linesFor: async (fen: string) => {
    searched.push(fen);
    const l = engine(fen);
    return l ? [{ uci: l.pv[0], ...l }] : null;
  },
}));
// The board: shows its position and takes a move typed into it.
let board: { fen: string; onMove: (u: string) => void; rings?: unknown } | null = null;
vi.mock('./Board', () => ({
  Board: (p: { fen: string; onMove: (u: string) => void; rings?: unknown }) => {
    board = p;
    return <div data-testid="board" data-fen={p.fen} />;
  },
}));

const { PlayoutDrill } = await import('./Playout');

// 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Bxf7+?? Kxf7, then knights to and fro.
const TRAP = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'c4f7', 'e8f7'];
const TAIL = ['b1c3', 'f7g8', 'c3b1', 'g8f7', 'b1c3', 'f7g8', 'c3b1', 'g8f7', 'b1c3', 'f7g8', 'c3b1', 'g8f7', 'b1c3', 'f7g8', 'c3b1', 'g8f7'];
function game(): GameRecord {
  const moves = [...TRAP, ...TAIL];
  const plies = moves.map((_, i) => i).filter((i) => i % 2 === 0);
  const ev = {
    ply: 6, fen: fenAtPly({ moves: TRAP }, 6), played: 'c4f7', playedSan: 'Bxf7+', best: 'e1g1', bestSan: 'O-O', bestLine: '', bestWp: 55, secondWp: 54,
    playedWp: 20, loss: 35, clock: null, opportunity: null, missed: false, majorError: true, errorLabel: 'loses-material', refutation: 'Kxf7', drill: false,
  } as unknown as GameEvent;
  return {
    id: 'g', date: '2026-12-01', timeClass: 'blitz', color: 'white', rated: true, moves,
    analysis: { decisions: plies.map((p) => [p, p === 6 ? 35 : 0, null]), events: [ev], facts: plies.map((p) => (p === 6 ? { ply: p, wp: 55, played: -2, best: 0 } : { ply: p, wp: 45, played: 0, best: 0 })) },
  } as unknown as GameRecord;
}
const loss: PlayoutItem = { id: 'playout:g:6', gameId: 'g', anchorPly: 6, kind: 'loss', check: 'moved', timeClass: 'blitz', date: '2026-12-01', color: 'white' };

let root: Root;
let host: HTMLDivElement;
const $ = (id: string) => host.querySelector(`[data-testid="${id}"]`);
const flush = async (ms = 0) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
const move = async (uci: string) => { await act(async () => { board!.onMove(uci); }); await flush(450); };

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  recorded.length = 0;
  searched.length = 0;
  board = null;
  // A quiet engine: every position level, and Black answers with the first quiet pawn move it has.
  engine = (fen) => {
    const pos = positionFromFen(fen);
    const quiet = (pos.turn === 'black' ? ['h7h6', 'h6h5', 'a7a6', 'a6a5', 'b7b6', 'g7g6', 'd7d6'] : ['a2a3', 'h2h3', 'b2b3']).find((u) => isLegalUci(pos, u));
    return { wp: 50, mate: null, pv: quiet ? [quiet] : [] };
  };
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('a run from his game', () => {
  it('replaying the game’s losing move stops the run on the capture, names the check, then gives one try', async () => {
    await act(async () => root.render(<PlayoutDrill item={loss} game={game()} start={4} level="normal" sessionId="s" context="apply" onDone={() => undefined} />));
    expect(host.textContent).toContain('Play 6 moves as you would in the game');
    expect(board!.fen).toBe(fenAtPly(game(), 4));
    await move('f1c4'); // as in the game: safe, and the game's reply comes
    expect($('playout-dots')?.getAttribute('data-done')).toBe('1');
    expect(board!.fen).toBe(fenAtPly(game(), 6));
    await move('c4f7'); // the game's mistake
    await flush(700);
    expect(host.querySelector('[data-testid="playout"]')?.getAttribute('data-phase')).toBe('stopped');
    expect($('playout-stop')?.textContent).toContain('Kxf7 takes your bishop.');
    expect($('playout-check')?.textContent).toBe('Ask what can take on f7.');
    expect(board!.fen.startsWith('r1bq1b1r/pppp1kpp')).toBe(true); // the capture played out
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ exerciseKind: 'playout', exerciseId: 'playout:g:6', outcome: 'fail', context: 'apply' });
    expect(recorded[0]!.themes).toEqual(expect.arrayContaining(['playout', 'loss', 'start:4', 'level:normal', 'stopped:2', 'check:moved', 'as-in-game']));
    // One try at a safe move in the same position: not recorded again.
    await act(async () => { (host.querySelector('[data-testid="playout-try"]') as HTMLButtonElement).click(); });
    expect(board!.fen).toBe(fenAtPly(game(), 6));
    await move('e1g1');
    expect($('playout-retry')?.getAttribute('data-safe')).toBe('true');
    expect($('playout-retry')?.textContent).toContain('O-O is safe.');
    expect(recorded).toHaveLength(1);
    expect($('playout-next')).not.toBeNull();
  });

  it('six safe moves off the game pass, against the engine’s replies', async () => {
    await act(async () => root.render(<PlayoutDrill item={loss} game={game()} start={6} level="far" sessionId="s" context="apply" onDone={() => undefined} />));
    expect($('playout-secs')).not.toBeNull(); // the seconds show at the far level
    for (const m of ['e1g1', 'a2a3', 'a3a4', 'b2b3', 'd2d3', 'h2h3']) await move(m);
    expect(host.querySelector('[data-testid="playout"]')?.getAttribute('data-phase')).toBe('passed');
    expect($('playout-passed')?.textContent).toContain('6 safe moves.');
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ outcome: 'success' });
    expect(recorded[0]!.themes).toEqual(expect.arrayContaining(['passed', 'timed', 'level:far']));
  });

  it('an engine that does not answer ends the run uncounted', async () => {
    engine = () => null;
    await act(async () => root.render(<PlayoutDrill item={loss} game={game()} start={6} level="normal" sessionId="s" context="apply" onDone={() => undefined} />));
    await move('e1g1'); // off the game: needs the engine
    expect(host.querySelector('[data-testid="playout"]')?.getAttribute('data-phase')).toBe('no-engine');
    expect(recorded[0]).toMatchObject({ outcome: 'skipped' });
  });
});
