import { describe, expect, it } from 'vitest';
import { CONCEPT_BY_ID } from '../content';
import type { SessionRecord } from '../db/types';
import type { GameEvent, GameRecord } from '../games/types';
import { COMEBACK, gameComeback } from './comeback';
import type { ConceptStatus } from './curriculum';

const DAY = 86_400_000;
const NOW = new Date('2026-12-09T12:00:00').getTime();
const TAUGHT = new Date('2026-11-20T12:00:00').getTime();

// A knight fork of king and rook, one move clearly best (as the analysis writes it).
const fork = (taken: boolean): GameEvent => ({
  ply: 124, fen: '8/8/4kp2/8/N7/1r4P1/6K1/8 w - - 11 63', played: taken ? 'a4c5' : 'g2f2', playedSan: taken ? 'Nc5+' : 'Kf2', best: 'a4c5', bestSan: 'Nc5+', bestLine: '63. Nc5+ Kd6 64. Nxb3',
  bestWp: 95, secondWp: 50, playedWp: taken ? 95 : 50, loss: taken ? 0 : 45, clock: null, opportunity: 'material', missed: !taken, majorError: !taken, errorLabel: null, refutation: null, drill: !taken,
});
let n = 0;
const game = (endDate: string, events: GameEvent[]): GameRecord => ({
  id: `g${++n}`, source: 'chess.com', url: null, date: endDate, endDate, endTime: '18:00:00', timeControl: '600', timeClass: 'rapid', color: 'white', result: 'loss',
  termination: null, playerRating: null, opponentRating: null, opponent: 'opponent', moves: [], clocks: null, analysis: { decisions: [], events },
} as unknown as GameRecord);
const status = (over: Partial<ConceptStatus> = {}): ConceptStatus => ({ concept: CONCEPT_BY_ID.get('tactics.double-attack')!, stage: 'demonstrated', lastTaughtAt: TAUGHT, ...over } as ConceptStatus);
const session = (daysAgo: number): SessionRecord => ({ id: 's', date: '', createdAt: NOW - daysAgo * DAY, updatedAt: 0, budgetMin: 15, plannerVersion: '', status: 'done', blocks: [{ kind: 'learn', budgetSec: 0, spentSec: 0, status: 'done', conceptId: 'tactics.double-attack', reason: '', notice: null, attemptUuids: [], comeback: 'games' }] });

describe('a topic that comes back from his games (ADR-083 §6a)', () => {
  const three = [game('2026-12-01', [fork(false)]), game('2026-12-02', [fork(false)]), game('2026-12-03', [fork(false), fork(true)])];
  it('3 forks missed and 1 taken since the lesson: back, said with its numbers', () => {
    expect(gameComeback({ games: three, statuses: [status()], sessions: [], now: NOW })).toEqual({ conceptId: 'tactics.double-attack', notice: '3 forks missed in your last 3 games.' });
  });
  it('as many taken as missed: not back', () => {
    const taken = [...three, game('2026-12-04', [fork(true)]), game('2026-12-05', [fork(true)])];
    expect(gameComeback({ games: taken, statuses: [status()], sessions: [], now: NOW })).toBeNull();
  });
  it('misses only before the lesson: not back', () => {
    expect(gameComeback({ games: three, statuses: [status({ lastTaughtAt: new Date('2026-12-04T00:00:00').getTime() })], sessions: [], now: NOW })).toBeNull();
  });
  it('a topic not yet learned is not "back"', () => {
    expect(gameComeback({ games: three, statuses: [status({ stage: 'new', lastTaughtAt: null })], sessions: [], now: NOW })).toBeNull();
  });
  it('at most once a week', () => {
    expect(gameComeback({ games: three, statuses: [status()], sessions: [session(3)], now: NOW })).toBeNull();
    expect(gameComeback({ games: three, statuses: [status()], sessions: [session(8)], now: NOW })).not.toBeNull();
  });
  it(`only the last ${COMEBACK.GAMES} games are looked at`, () => {
    const quiet = Array.from({ length: COMEBACK.GAMES }, (_, i) => game(`2026-12-0${(i % 5) + 4}`, []));
    expect(gameComeback({ games: [...three, ...quiet], statuses: [status()], sessions: [], now: NOW })).toBeNull();
  });
});
