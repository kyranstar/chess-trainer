import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONCEPT_BY_ID } from '../content';
import type { Attempt } from '../db/types';
import { namedAnswers, topicAim, topicPuzzles, topicRung } from './topicLadder';
import type { Puzzle } from './types';

const fork = CONCEPT_BY_ID.get('tactics.double-attack')!;
const T0 = Date.UTC(2026, 11, 9, 12);
let k = 0;
const answer = (outcome: Attempt['outcome'], over: Partial<Attempt> = {}): Attempt => ({
  uuid: `t${k}`, deviceId: 'd', sessionId: null, context: 'apply', exerciseId: `lichess:${k}`, exerciseKind: 'puzzle', contentVersion: 'v', conceptId: fork.id, themes: ['fork'],
  rating: 900, ts: T0 + k++ * 60_000, tzOffsetMin: 0, elapsedMs: 1000, firstMove: null, played: [], mistakes: 0, hints: 0, outcome, acceptedAlternative: false,
  fresh: true, scheduledReview: false, daysSinceLast: null, schedulerVersion: 'x', named: true, ...over,
});
const times = (n: number, o: Attempt['outcome']) => Array.from({ length: n }, () => answer(o));

describe('the topic ladder (ADR-083)', () => {
  it('starts well under the level and never over 900', () => {
    expect(topicRung(1625, 400, [])).toBe(900);
    expect(topicRung(1100, 400, [])).toBe(500);
    expect(topicRung(700, 450, [])).toBe(450);
  });
  it('climbs 150 a solve for eight answers, then 50, up to 150 over the level', () => {
    expect(topicRung(1625, 400, times(9, 'success'))).toBe(1775);
    expect(topicRung(2000, 400, times(8, 'success'))).toBe(2100);
    expect(topicRung(2000, 400, times(9, 'success'))).toBe(2150);
  });
  it('a miss steps down 100, not under the bottom', () => {
    expect(topicRung(1625, 400, [answer('fail')])).toBe(800);
    expect(topicRung(700, 450, [answer('fail')])).toBe(450);
  });
  it('a hint counts as a miss; skips and unnamed answers are left out', () => {
    expect(topicRung(1625, 400, [answer('assisted')])).toBe(800);
    const all = [answer('skipped'), answer('success', { named: undefined }), answer('success', { conceptId: 'tactics.pin' }), answer('success')];
    expect(namedAnswers(all, fork.id)).toHaveLength(1);
  });
  it('a later sitting starts where the last one rested', () => {
    const minuteApart = [answer('success'), answer('success')];
    const weekApart = [answer('success', { ts: T0 }), answer('success', { ts: T0 + 7 * 86_400_000 })];
    expect(topicRung(1625, 400, namedAnswers(weekApart, fork.id))).toBe(topicRung(1625, 400, namedAnswers(minuteApart, fork.id)));
  });
});

describe('the positions of a topic', () => {
  const p = (id: string, fen: string, moves: string, themes: string[], rating = 600): Puzzle => ({ id, fen, moves, rating, rd: 80, pop: 90, plays: 100, themes, game: '' });
  // Black has just played ...Kd6-e6; the knight then forks king and rook from c5.
  const before = '8/8/3k1p2/8/N7/1r4P1/6K1/8 b - - 10 62';
  it('keeps only forks whose first move forks', () => {
    const pool = [
      p('f1', before, 'd6e6 a4c5 e6d6 c5b3', ['fork']),
      p('f2', before, 'd6e6 g2f2', ['fork']),
      p('pin', before, 'd6e6 a4c5', ['pin']),
    ];
    expect(topicPuzzles(pool, fork).map((x) => x.id)).toEqual(['f1']);
    expect(topicAim(fork, 1625, pool, [])).toEqual({ target: 900, window: 60, floor: 700 });
  });
  it('the pack has easy forks', () => {
    const pack = JSON.parse(readFileSync('public/packs/lichess-core.json', 'utf8')) as Puzzle[];
    const easy = topicPuzzles(pack, fork).filter((x) => x.rating < 900).length;
    expect(easy).toBeGreaterThanOrEqual(40);
  });
});
