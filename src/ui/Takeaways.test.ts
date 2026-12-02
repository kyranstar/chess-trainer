import { describe, expect, it } from 'vitest';
import type { Attempt } from '../db/types';
import { takeawayLines, takeawayRows } from './Takeaways';

let k = 0;
const a = (over: Partial<Attempt>): Attempt => ({
  uuid: `a${++k}`, deviceId: 'd', sessionId: 's', context: 'apply', exerciseId: `lichess:${k}`, exerciseKind: 'puzzle', contentVersion: 'p', conceptId: null, themes: [],
  rating: 1000, ts: k, tzOffsetMin: 0, elapsedMs: 1, firstMove: null, played: [], mistakes: 0, hints: 0, outcome: 'success', acceptedAlternative: false, fresh: true,
  scheduledReview: false, daysSinceLast: null, schedulerVersion: 's', ...over,
});
const move = (grade: string) => a({ exerciseKind: 'own-move', exerciseId: `move:g:${k}`, themes: ['own-move', grade], rating: null, outcome: grade === 'mistake' || grade === 'blunder' ? 'fail' : 'success' });

describe('what to take from a stretch of practice (ADR-069)', () => {
  it('each kind that came up is a row of "k of n" with its own word; a kind that did not come up is not there', () => {
    const rows = takeawayRows([a({}), a({}), a({ outcome: 'fail' }), move('best'), move('good'), move('inaccuracy'), move('mistake'), move('blunder'), move('blunder')]);
    expect(rows.map((r) => `${r.label}: ${r.k} of ${r.n} ${r.unit}`)).toEqual(['New puzzles: 2 of 3 solved first try', 'Your own moves: 3 of 6 sound']);
    expect(rows[1]!.sub).toBe('1 mistake, 2 blunders');
    expect(takeawayRows([])).toEqual([]);
  });

  it('says where most was missed and what was all right, only for a kind with at least two answers', () => {
    const rows = takeawayRows([a({}), a({}), move('mistake'), move('blunder'), move('good'), a({ exerciseKind: 'sense', exerciseId: 'sense:safe-or-not:g:3', outcome: 'fail' })]);
    const { weakest, clean } = takeawayLines(rows);
    expect(weakest?.label).toBe('Your own moves');
    expect(clean.map((r) => r.label)).toEqual(['New puzzles']);
    // One answer of a kind says nothing about the kind.
    expect(takeawayLines(takeawayRows([a({ outcome: 'fail' })]))).toEqual({ weakest: null, clean: [] });
  });
});
