import { describe, expect, it } from 'vitest';
import type { TopicTurn } from './topicPractice';
import { afterTurn, nextTurn, type SenseKind, type TurnSources, type TurnState } from './turns';

type P = { playout: string; opening: string; drill: string; move: string; sense: string };

/** Sources that always have something, unless told otherwise. */
function sources(o: Partial<{ topic: TopicTurn | null; playout: boolean; opening: boolean; drill: boolean; move: boolean; sense: boolean }> = {}): TurnSources<P> {
  return {
    topic: () => (o.topic === undefined ? 'named' : o.topic),
    playout: () => (o.playout === false ? null : 'playout'),
    opening: () => (o.opening === false ? null : 'opening'),
    drill: (topic) => (o.drill === false ? null : topic ? 'topic-drill' : 'drill'),
    move: () => (o.move === false ? null : 'move'),
    sense: (kind: SenseKind) => (o.sense === false ? null : kind),
  };
}

const state = (o: Partial<TurnState> = {}): TurnState => ({ part: 'apply', index: 0, offset: 0, lesson: false, topic: false, carry: false, games: true, runOpen: false, lessonOutAt: null, ...o });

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
  it('a timed part ends when its time is up', () => {
    expect(afterTurn({ ...base, part: 'test', positions: null, timeUp: false })).toBe('next');
    expect(afterTurn({ ...base, part: 'test', positions: null, timeUp: true })).toBe('end');
    expect(afterTurn({ ...base, part: 'test', positions: null, timeUp: true, last: true })).toBe('stretch');
  });
});
