// @vitest-environment jsdom
/**
 * The opening run end to end with the engine, the database and the board stood in: repertoire
 * moves recalled inside the run, the stop on a big error with the reply on the board, the one
 * try and the move added to the repertoire, and a clean run (ADR-087).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fenAfter, isLegalUci, positionFromFen, positionKey } from '../chess/rules';
import type { Attempt } from '../db/types';
import { makeEntry, type OpeningBook, START_FEN } from '../openings/repertoire';

const recorded: Partial<Attempt>[] = [];
const added: { san: string }[][] = [];
let engine: (fen: string) => { wp: number; pv: string[]; mate: number | null } | null = () => null;

vi.mock('../app/store', () => ({ useDb: () => ({}), useFocusMode: () => undefined, useLearner: () => ({ ready: true, attempts: [] }) }));
vi.mock('../app/tapGuard', () => ({ useArmed: () => true, useScreenChange: () => undefined }));
vi.mock('../db/db', () => ({ recordAttempt: async (_db: unknown, a: Partial<Attempt>) => { recorded.push(a); return a; } }));
vi.mock('../openings/auto', () => ({ putByHand: async (_db: unknown, es: { san: string }[]) => { added.push(es); }, refreshRepertoire: async () => undefined }));
vi.mock('../engine/interactive', () => ({
  linesFor: async (fen: string) => {
    const l = engine(fen);
    return l ? [{ uci: l.pv[0], ...l }] : null;
  },
}));
let board: { fen: string; onMove: (u: string) => void } | null = null;
vi.mock('./Board', () => ({
  Board: (p: { fen: string; onMove: (u: string) => void }) => {
    board = p;
    return <div data-testid="board" data-fen={p.fen} />;
  },
}));

const { OpeningRun } = await import('./OpeningRun');

const key = (ucis: string[]) => positionKey(fenAfter(START_FEN, ucis));
const mv = (uci: string, san: string, n: [number, number], wp?: number) => ({ uci, san, n, wp });
const pos = (moves: ReturnType<typeof mv>[], bestWp?: number, bestSan?: string) => ({ n: [moves.reduce((t, m) => t + m.n[0]!, 0), moves.reduce((t, m) => t + m.n[1]!, 0)], moves, bestWp, bestSan });
const PREFIX = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'];
const book: OpeningBook = {
  manifest: { id: 'openings-lichess', version: 't', bands: [0, 1000], source: { month: 't', license: 'CC0-1.0', url: '' }, games: { used: 1000 }, filters: {} },
  positions: { [key(PREFIX)]: pos([mv('d2d3', 'd3', [50, 50], 52), mv('d1e2', 'Qe2', [5, 5], 30)], 52, 'd3') },
};
const entries = [
  makeEntry('white', START_FEN, [], 'e2e4', 0),
  makeEntry('white', fenAfter(START_FEN, PREFIX.slice(0, 2)), ['e4', 'e5'], 'g1f3', 0),
  makeEntry('white', fenAfter(START_FEN, PREFIX.slice(0, 4)), ['e4', 'e5', 'Nf3', 'Nc6'], 'f1c4', 0),
];
// Black's first three moves are fixed (as from one of his games); after that the engine plays.
const script = { kind: 'game' as const, gameId: 'none', moves: PREFIX };

let root: Root;
let host: HTMLDivElement;
const $ = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const phase = () => $('opening-run')!.dataset.phase;
const flush = async (ms = 0) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
const move = async (uci: string) => { await act(async () => { board!.onMove(uci); }); await flush(450); };
const click = async (id: string) => { await act(async () => { $(id)!.click(); }); await flush(50); };

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  recorded.length = 0;
  added.length = 0;
  board = null;
  // A quiet engine: every position level; Black answers with a quiet pawn move, or takes on e2 after Qe2.
  engine = (fen) => {
    const p = positionFromFen(fen);
    const quiet = (p.turn === 'black' ? ['h7h6', 'h6h5', 'a7a6', 'a6a5', 'b7b6'] : ['a2a3', 'h2h3', 'b2b3', 'g2g3']).find((u) => isLegalUci(p, u));
    return { wp: 50, mate: null, pv: quiet ? [quiet] : [] };
  };
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<OpeningRun side="white" script={script} seed="s" book={book} band={0} entries={entries} games={[]} sessionId={null} context="apply" onDone={() => undefined} />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('the opening run', () => {
  it('recalls his repertoire moves inside the run, then stops on a big error and offers one try', async () => {
    await move('e2e4');
    await move('g1f3');
    await move('f1c4');
    const recalls = recorded.filter((a) => a.exerciseKind === 'opening');
    expect(recalls.map((a) => [a.outcome, a.themes])).toEqual([['success', ['in-run']], ['success', ['in-run']], ['success', ['in-run']]]);
    expect(board!.fen).toBe(fenAfter(START_FEN, PREFIX));
    await move('d1e2');
    expect(phase()).toBe('stopped');
    // The reply is played on the board first, then the line is written out.
    expect($('orun-stop')).toBeNull();
    await flush(700);
    expect(board!.fen).toBe(fenAfter(START_FEN, [...PREFIX, 'd1e2', 'h7h6']));
    expect($('orun-stop')!.textContent).toContain('4.Qe2 h6');
    const run = recorded.find((a) => a.exerciseKind === 'opening-run')!;
    expect(run.outcome).toBe('fail');
    expect(run.exerciseId).toBe(`orun:white:${PREFIX.join(',')}`);
    expect(run.themes).toEqual(expect.arrayContaining(['source:game', 'mine:3', 'past:0', 'stopped:4', 'past-repertoire']));
    await click('orun-try');
    expect(phase()).toBe('retry');
    await move('d2d3');
    expect(phase()).toBe('retried');
    expect($('orun-retry')!.dataset.ok).toBe('true');
    // Nothing of his here yet: the statistics' best move can be added.
    await click('orun-add');
    expect(added[0]!.map((e) => e.san)).toEqual(['d3']);
    expect($('orun-added')!.textContent).toContain('d3');
    // Only one run attempt for the run.
    expect(recorded.filter((a) => a.exerciseKind === 'opening-run')).toHaveLength(1);
  });

  it('passes after four of his moves past the repertoire with no big error', async () => {
    for (const u of ['e2e4', 'g1f3', 'f1c4', 'd2d3', 'a2a3', 'h2h3', 'b2b3']) await move(u);
    expect(phase()).toBe('passed');
    const run = recorded.find((a) => a.exerciseKind === 'opening-run')!;
    expect(run.outcome).toBe('success');
    expect(run.themes).toEqual(expect.arrayContaining(['passed', 'mine:7', 'past:4']));
  });

  it('shows his repertoire move beside a different sound move, and goes on', async () => {
    await move('e2e4');
    await move('f1c4'); // 2.Bc4 instead of his 2.Nf3: level by the engine
    expect(phase()).toBe('play');
    expect($('orun-aside')!.textContent).toBe(' Your repertoire: Nf3');
    expect(recorded.find((a) => a.exerciseKind === 'opening' && a.outcome === 'fail')).toBeTruthy();
  });
});
