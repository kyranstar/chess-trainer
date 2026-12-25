import { describe, expect, it } from 'vitest';
import type { TopicTurn } from './topicPractice';
import { afterTurn, maiaSlot, nextTurn, type SenseKind, type Turn, type TurnSources, type TurnState, WARMUP, warmupLength } from './turns';

type P = { playout: string; opening: string; drill: string; move: string; sense: string; review: string };

/** Sources that always have something, unless told otherwise. */
function sources(o: Partial<{ topic: TopicTurn | null; playout: boolean; opening: boolean; drill: boolean; move: boolean; sense: boolean; review: boolean }> = {}): TurnSources<P> {
  return {
    topic: () => (o.topic === undefined ? 'named' : o.topic),
    playout: () => (o.playout === false ? null : 'playout'),
    opening: () => (o.opening === false ? null : 'opening'),
    drill: (topic) => (o.drill === false ? null : topic ? 'topic-drill' : 'drill'),
    move: () => (o.move === false ? null : 'move'),
    sense: (kind: SenseKind) => (o.sense === false ? null : kind),
    review: () => (o.review === false ? null : 'due'),
  };
}

const state = (o: Partial<TurnState> = {}): TurnState => ({ part: 'apply', index: 0, offset: 0, lesson: false, topic: false, carry: false, games: true, runOpen: false, lessonOutAt: null, reviewsLeft: 0, reviewsAsked: 0, afterReview: false, ...o });

/**
 * A part played turn by turn as the screen does: each review asked lowers what is left and is
 * counted, and the next turn knows whether the last was one.
 */
function play(n: number, o: Partial<TurnState> = {}, src = sources()): string[] {
  let left = o.reviewsLeft ?? 0;
  let asked = 0;
  let after = false;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const t: Turn<P> = nextTurn(state({ ...o, index: (o.index ?? 0) + i, offset: i, reviewsLeft: left, reviewsAsked: asked, afterReview: after }), src);
    after = t.kind === 'review';
    if (after) { left--; asked++; }
    out.push('pick' in t ? `${t.kind}:${t.pick}` : t.kind);
  }
  return out;
}

/** The kinds (and picks) of the first `n` turns of a part, its index starting at `from`. */
function run(n: number, o: Partial<TurnState> = {}, src = sources(), from = 0): string[] {
  return Array.from({ length: n }, (_, i) => {
    const t = nextTurn(state({ ...o, index: from + i, offset: i }), src);
    return 'pick' in t ? `${t.kind}:${t.pick}` : t.kind;
  });
}

describe('the next turn of the day (ADR-107)', () => {
  it('a practice part with no lesson: the play-out, the opening run, then his games four by four', () => {
    expect(run(10)).toEqual([
      'playout:playout', 'opening:opening',
      // index 2, 3: slot 1, a move he missed; index 4, 5: slot 2, his move; index 6, 7: slot 3, sense
      // (the kind by pairs: pair 3 asks chance-or-not); then slot 0, his move
      'drill:drill', 'drill:drill', 'move:move', 'move:move', 'sense:chance-or-not', 'sense:chance-or-not', 'move:move', 'move:move',
    ]);
  });

  it('after a lesson: three of its positions first, then his games and the lesson by turns (ADR-084)', () => {
    expect(run(9, { lesson: true })).toEqual([
      'lesson-puzzle', 'lesson-puzzle', 'lesson-puzzle',
      'playout:playout', 'opening:opening', 'drill:drill', 'lesson-puzzle', 'move:move', 'lesson-puzzle',
    ]);
  });

  it('with no play-out or opening run due, those turns go to his games', () => {
    expect(run(4, { lesson: true }, sources({ playout: false, opening: false }))).toEqual(['lesson-puzzle', 'lesson-puzzle', 'lesson-puzzle', 'move:move']);
  });

  it('yesterday’s carried practice has neither the play-out nor the opening run', () => {
    expect(run(2, { carry: true })).toEqual(['move:move', 'move:move']);
  });

  it('a missed move that is not there falls to his own move, and a run on one clock goes on', () => {
    expect(run(4, {}, sources({ playout: false, opening: false, drill: false }))).toEqual(['move:move', 'move:move', 'move:move', 'move:move']);
    expect(nextTurn(state({ index: 6, offset: 6, runOpen: true }), sources())).toEqual({ kind: 'move', pick: 'move' });
  });

  it('the lesson’s positions run out: every later turn is from his games', () => {
    expect(run(2, { lesson: true, lessonOutAt: 0 }, sources({ playout: false, opening: false }))).toEqual(['move:move', 'drill:drill']);
  });

  it('nothing to ask: the lesson’s position, or an empty part', () => {
    const none = sources({ playout: false, opening: false, drill: false, move: false, sense: false });
    expect(run(1, { lesson: true, offset: 3 }, none)).toEqual(['lesson-puzzle']);
    expect(run(1, {}, none)).toEqual(['empty']);
    expect(run(1, { games: false })).toEqual(['empty']);
    expect(run(1, { games: false, lesson: true })).toEqual(['lesson-puzzle']);
  });

  it('a topic day asks by name, then its pattern from his games, then his moves, and no questions of sense (ADR-083)', () => {
    const at = (topic: TopicTurn | null, o: Partial<Parameters<typeof sources>[0]> = {}) => nextTurn(state({ lesson: true, topic: true, index: 9, offset: 9 }), sources({ topic, ...o }));
    expect(at('named')).toEqual({ kind: 'topic-puzzle' });
    expect(at('games')).toEqual({ kind: 'drill', pick: 'topic-drill' });
    expect(at('games', { drill: false })).toEqual({ kind: 'topic-puzzle' });
    expect(at('move')).toEqual({ kind: 'move', pick: 'move' });
    expect(at(null)).toEqual({ kind: 'topic-empty' });
    expect(nextTurn(state({ lesson: true, topic: true, games: false }), sources({ topic: 'named' }))).toEqual({ kind: 'topic-puzzle' });
  });

  it('the test’s mix: questions of sense and positions take turns, the two kinds of question alternating', () => {
    expect(run(6, { part: 'test' })).toEqual(['sense:safe-or-not', 'mixed-puzzle', 'sense:chance-or-not', 'mixed-puzzle', 'sense:safe-or-not', 'mixed-puzzle']);
    expect(run(2, { part: 'test', games: false })).toEqual(['mixed-puzzle', 'mixed-puzzle']);
    expect(run(1, { part: 'test' }, sources({ sense: false }))).toEqual(['mixed-puzzle']);
  });
});

describe('the warm-up and the day\u2019s reviews (ADR-108)', () => {
  it('the warm-up: two easy positions, then one review; with no review left, it ends there', () => {
    expect(play(3, { part: 'warmup', reviewsLeft: 5 })).toEqual(['warmup', 'warmup', 'review:due']);
    expect(warmupLength(5)).toBe(WARMUP + 1);
    expect(warmupLength(0)).toBe(WARMUP);
    expect(nextTurn(state({ part: 'warmup', offset: 2, reviewsLeft: 0 }), sources())).toEqual({ kind: 'empty' });
    expect(nextTurn(state({ part: 'warmup', offset: 2, reviewsLeft: 3 }), sources({ review: false }))).toEqual({ kind: 'empty' });
  });

  it('the other four come one after each position of the practice, and its own order is unchanged by them', () => {
    const own = run(6, { lesson: true });
    const withReviews = play(10, { lesson: true, reviewsLeft: 4 });
    expect(withReviews).toEqual([own[0], 'review:due', own[1], 'review:due', own[2], 'review:due', own[3], 'review:due', own[4], own[5]]);
  });

  it('without a lesson too: the play-out and the opening run keep their places among his own turns', () => {
    expect(play(6, { reviewsLeft: 2 })).toEqual(['playout:playout', 'review:due', 'opening:opening', 'review:due', 'drill:drill', 'drill:drill']);
  });

  it('never inside a run on one clock, never in yesterday\u2019s carried practice, never in the test', () => {
    expect(nextTurn(state({ offset: 3, reviewsLeft: 2, runOpen: true }), sources())).toEqual({ kind: 'move', pick: 'move' });
    expect(play(3, { carry: true, reviewsLeft: 2 })).toEqual(run(3, { carry: true }));
    expect(play(2, { part: 'test', reviewsLeft: 2 })).toEqual(['sense:safe-or-not', 'mixed-puzzle']);
  });

  it('a review that cannot be found is passed over for the part\u2019s own turn', () => {
    expect(play(3, { reviewsLeft: 2 }, sources({ review: false }))).toEqual(run(3, {}, sources()));
  });
});

describe('what follows a turn', () => {
  const base = { part: 'apply' as const, positions: 8, done: 0, worth: 1, timeUp: false, last: false, stretch: false };
  it('a counted part goes on until its positions are done, a run counting by its worth (ADR-093)', () => {
    expect(afterTurn(base)).toBe('next');
    expect(afterTurn({ ...base, done: 7 })).toBe('end');
    expect(afterTurn({ ...base, done: 5, worth: 3 })).toBe('end');
    expect(afterTurn({ ...base, done: 4, worth: 3 })).toBe('next');
  });
  it('the last part ends on one harder position, whose own stream of one then ends the day (ADR-070)', () => {
    expect(afterTurn({ ...base, done: 7, last: true })).toBe('stretch');
    // the harder position is not counted, so the part does not end on it here...
    expect(afterTurn({ ...base, done: 7, last: true, stretch: true })).toBe('next');
    // ...unless the time is up
    expect(afterTurn({ ...base, done: 7, last: true, stretch: true, timeUp: true })).toBe('end');
  });
  it('the warm-up ends on its count and never on the harder last position; a review in practice counts for nothing', () => {
    expect(afterTurn({ ...base, part: 'warmup', positions: 3, done: 1, last: true })).toBe('next');
    expect(afterTurn({ ...base, part: 'warmup', positions: 3, done: 2, last: true })).toBe('end');
    expect(afterTurn({ ...base, done: 7, worth: 0 })).toBe('next');
  });
  it('a timed part ends when its time is up', () => {
    expect(afterTurn({ ...base, part: 'test', positions: null, timeUp: false })).toBe('next');
    expect(afterTurn({ ...base, part: 'test', positions: null, timeUp: true })).toBe('end');
    expect(afterTurn({ ...base, part: 'test', positions: null, timeUp: true, last: true })).toBe('stretch');
  });
});

describe('the Maia puzzles in practice (ADR-113)', () => {
  const base = { part: 'apply' as const, lesson: false, topic: false, carry: false, games: false, runOpen: false, lessonOutAt: null, reviewsLeft: 0, reviewsAsked: 0, afterReview: false };
  const src = (maia?: (n: number) => string | null) => ({
    topic: () => null, playout: () => null, opening: () => null, drill: () => null, move: () => null, sense: () => null, review: () => null,
    ...(maia ? { maia } : {}),
  });

  it('come third of every three of the part\'s own turns, numbered for their kind', () => {
    const kinds = Array.from({ length: 9 }, (_, i) => nextTurn({ ...base, index: i, offset: i }, src((n) => `m${n}`)));
    expect(kinds.map((t) => (t.kind === 'maia' ? t.pick : t.kind))).toEqual(['empty', 'empty', 'm0', 'empty', 'empty', 'm1', 'empty', 'empty', 'm2']);
    expect(maiaSlot(4, true)).toBe(null);
    expect(maiaSlot(5, true)).toBe(0);
  });

  it('give way to the play-out and the opening run, a topic, a run on one clock, and curves not on the device', () => {
    expect(nextTurn({ ...base, index: 2, offset: 2, topic: true }, src(() => 'm')).kind).not.toBe('maia');
    expect(nextTurn({ ...base, index: 2, offset: 2, runOpen: true }, src(() => 'm')).kind).not.toBe('maia');
    expect(nextTurn({ ...base, index: 2, offset: 2 }, src()).kind).toBe('empty');
    expect(nextTurn({ ...base, index: 2, offset: 2 }, src(() => null)).kind).toBe('empty');
  });

  it('take a new position or one of his own moves, never a missed move, a question of sense or the lesson\'s positions', () => {
    const games = { ...src((n) => `m${n}`), drill: () => 'd', move: () => 'v', sense: () => 's' };
    // After a warm-up of three, eight practice turns with his games: two Maia puzzles, the missed move and the question of sense kept.
    const day = Array.from({ length: 8 }, (_, i) => nextTurn({ ...base, games: true, index: 3 + i, offset: i }, games).kind);
    expect(day.filter((k) => k === 'maia')).toHaveLength(2);
    expect(day).toContain('drill');
    expect(day).toContain('sense');
    // A lesson day: the turn that would be the missed move, and a lesson's own position, stay as they were.
    expect(nextTurn({ ...base, lesson: true, games: true, index: 5, offset: 5 }, games).kind).toBe('drill');
    expect(nextTurn({ ...base, lesson: true, games: true, index: 8, offset: 8 }, games).kind).toBe('lesson-puzzle');
    expect(nextTurn({ ...base, lesson: true, index: 5, offset: 5 }, games).kind).toBe('lesson-puzzle');
  });
});
