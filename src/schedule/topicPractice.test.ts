import { describe, expect, it } from 'vitest';
import { CONCEPT_BY_ID } from '../content';
import type { GameEvent, GameRecord } from '../games/types';
import { topicDrills, topicTurn } from './topicPractice';

const all = { puzzlesLeft: true, drillsLeft: true, movesLeft: true };

describe('the practice after a topic lesson (ADR-083)', () => {
  it('two thirds named puzzles, then his games, then his own moves', () => {
    expect(topicTurn({ spentSec: 0, budgetSec: 600, ...all })).toBe('named');
    expect(topicTurn({ spentSec: 400, budgetSec: 600, ...all })).toBe('games');
    expect(topicTurn({ spentSec: 400, budgetSec: 600, ...all, drillsLeft: false })).toBe('move');
    expect(topicTurn({ spentSec: 400, budgetSec: 600, puzzlesLeft: true, drillsLeft: false, movesLeft: false })).toBe('named');
  });
  it('no puzzles left: straight to his games; nothing at all: the part ends', () => {
    expect(topicTurn({ spentSec: 100, budgetSec: 600, ...all, puzzlesLeft: false })).toBe('games');
    expect(topicTurn({ spentSec: 100, budgetSec: 600, puzzlesLeft: false, drillsLeft: false, movesLeft: false })).toBeNull();
  });

  const event = (e: Partial<GameEvent>): GameEvent => ({
    ply: 124, fen: '', played: '', playedSan: '', best: '', bestSan: '', bestLine: '', bestWp: 95, secondWp: 50, playedWp: 50, loss: 45, clock: null,
    opportunity: 'material', missed: true, majorError: true, errorLabel: null, refutation: null, drill: true, ...e,
  });
  const game = (events: GameEvent[]): GameRecord => ({ id: 'g', endDate: '2026-12-01', color: 'white', analysis: { decisions: [], events } } as unknown as GameRecord);
  const forkMissed = event({ fen: '8/8/4kp2/8/N7/1r4P1/6K1/8 w - - 11 63', played: 'g2f2', best: 'a4c5', bestLine: '63. Nc5+ Kd6 64. Nxb3' });
  const freePiece = event({ ply: 20, fen: '4k3/8/8/4n3/8/8/4R3/4K3 w - - 0 1', played: 'e1d1', best: 'e2e5', bestLine: '1. Rxe5+' });
  it('his games give the forks he missed, not other chances', () => {
    const out = topicDrills([game([forkMissed, freePiece])], CONCEPT_BY_ID.get('tactics.double-attack')!);
    expect(out.map((d) => d.event.best)).toEqual(['a4c5']);
  });
  it('a topic with no pattern in games gives none', () => {
    expect(topicDrills([game([forkMissed])], CONCEPT_BY_ID.get('endgame.opposition')!)).toEqual([]);
  });
});
