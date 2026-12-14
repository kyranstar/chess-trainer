/**
 * The next turn of the day's practice and mixed-test parts, as one pure function (ADR-107).
 *
 * The rules of which exercise comes when (the play-out first, then the opening run, his games
 * in fours, the lesson's positions first, a topic asked by name, the test's mix) used to be
 * six latched choices inside the run screen. Here they are one ordered function of the part's
 * state; what each exercise is comes from `sources`, which the screen fills from the stored
 * games, attempts and positions. The screen keeps one latch: the turn chosen for an index.
 */
import { LESSON_LEAD, practiceTurn } from './practiceTurns';
import type { TopicTurn } from './topicPractice';

/** The payload types of the exercises a turn can carry (the screen's own types). */
export type TurnPicks = { playout: unknown; opening: unknown; drill: unknown; move: unknown; sense: unknown };

export type SenseKind = 'safe-or-not' | 'chance-or-not';

/** Where each exercise comes from. Each returns null when it has nothing to ask. */
export type TurnSources<T extends TurnPicks> = {
  /** A topic day's split of the turn (ADR-083), worked out from what is left. */
  topic: () => TopicTurn | null;
  /** The day's play-out (ADR-086), when one is due today. */
  playout: () => T['playout'] | null;
  /** The day's opening run (ADR-087); null also while the book or repertoire is loading. */
  opening: () => T['opening'] | null;
  /** A move he missed in a game, of the topic's pattern on a topic day. */
  drill: (topic: boolean) => T['drill'] | null;
  /** One of his own moves to find again. */
  move: () => T['move'] | null;
  /** A question of sense of this kind, or of the other when this one has run out. */
  sense: (kind: SenseKind) => T['sense'] | null;
};

export type TurnState = {
  part: 'apply' | 'test';
  /** The turn's index in the session's run (it keeps counting across parts). */
  index: number;
  /** The turn's index within this part. */
  offset: number;
  /** The part follows a lesson: its positions come first (ADR-084). */
  lesson: boolean;
  /** A topic day: the topic asked by its name (ADR-083). */
  topic: boolean;
  /** Yesterday's practice carried over (ADR-085): no play-out or opening run in it. */
  carry: boolean;
  /** His games are loaded (an empty list counts as loaded). */
  games: boolean;
  /** A run on one clock is open (ADR-073): its next position comes now. */
  runOpen: boolean;
  /** The turn of this part where the lesson's positions ran out, if they did. */
  lessonOutAt: number | null;
};

export type Turn<T extends TurnPicks> =
  | { kind: 'playout'; pick: T['playout'] }
  | { kind: 'opening'; pick: T['opening'] }
  | { kind: 'drill'; pick: T['drill'] }
  | { kind: 'move'; pick: T['move'] }
  | { kind: 'sense'; pick: T['sense'] }
  /** A topic's own position asked by name, from the pack. */
  | { kind: 'topic-puzzle' }
  /** A topic day with nothing left to ask. */
  | { kind: 'topic-empty' }
  /** One of the lesson's positions. */
  | { kind: 'lesson-puzzle' }
  /** A practice part with nothing left to ask. */
  | { kind: 'empty' }
  /** The test's mix: a position from a topic already learned. */
  | { kind: 'mixed-puzzle' };

/** The turn at `s.index`, in the order the decisions of ADR-074 to ADR-087 set. */
export function nextTurn<T extends TurnPicks>(s: TurnState, src: TurnSources<T>): Turn<T> {
  if (s.part === 'test') {
    // Questions of sense and positions take turns in the test's mix.
    if (s.games && s.index % 2 === 0) {
      const pick = src.sense(Math.floor(s.index / 2) % 2 === 0 ? 'safe-or-not' : 'chance-or-not');
      if (pick !== null) return { kind: 'sense', pick };
    }
    return { kind: 'mixed-puzzle' };
  }
  const topic = s.topic ? src.topic() : null;
  const practice = practiceTurn(s.offset, s.lesson, s.lessonOutAt);
  if (s.games) {
    const lead = s.lesson ? LESSON_LEAD : 0;
    // The play-out, then the opening run, as the first turns from his games, once a day.
    if (!s.carry && !s.runOpen && s.offset === lead) {
      const pick = src.playout();
      if (pick !== null) return { kind: 'playout', pick };
    }
    if (!s.carry && !s.runOpen && s.offset === lead + 1) {
      const pick = src.opening();
      if (pick !== null) return { kind: 'opening', pick };
    }
    // His games four by four: his move, a move he missed, his move, a question of sense (ADR-074).
    const slot = s.lesson ? practice.ownBefore % 4 : Math.floor(s.index / 2) % 4;
    if (s.topic ? topic === 'games' : practice.own && slot === 1 && !s.runOpen) {
      const pick = src.drill(s.topic);
      if (pick !== null) return { kind: 'drill', pick };
    }
    if (s.topic ? s.runOpen || topic === 'move' : s.runOpen || (practice.own && slot !== 3)) {
      const pick = src.move();
      if (pick !== null) return { kind: 'move', pick };
    }
    if (!s.topic && practice.own) {
      const turns = s.lesson ? Math.floor(practice.ownBefore / 4) : Math.floor(s.index / 2);
      const pick = src.sense(turns % 2 === 0 ? 'safe-or-not' : 'chance-or-not');
      if (pick !== null) return { kind: 'sense', pick };
    }
  }
  if (s.topic) return topic === null ? { kind: 'topic-empty' } : { kind: 'topic-puzzle' };
  if (s.lesson && s.lessonOutAt === null) return { kind: 'lesson-puzzle' };
  return { kind: 'empty' };
}

/**
 * What follows a turn of the part (ADR-070, ADR-085, ADR-093): the next turn, the day's one
 * harder last position, or the end of the part.
 */
export function afterTurn(o: {
  part: 'apply' | 'test';
  /** The part ends on a count of positions (practice since ADR-085). */
  positions: number | null;
  done: number;
  /** The turn's worth in positions: 1, or a run's 1 to 3 (ADR-093). */
  worth: number;
  timeUp: boolean;
  /** No part after this one is still to come. */
  last: boolean;
  /** The turn was the day's last, harder position. */
  stretch: boolean;
}): 'next' | 'stretch' | 'end' {
  const reached = o.part === 'apply' && o.positions !== null && !o.stretch && o.done + o.worth >= o.positions;
  if (!o.timeUp && !reached) return 'next';
  if (o.last && !o.stretch) return 'stretch';
  return 'end';
}
