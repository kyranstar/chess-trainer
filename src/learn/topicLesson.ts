/**
 * The topic loop's lesson (ADR-083): read, then guided. The reading is an open text cut, never
 * reworded (Wikipedia, CC BY-SA): each screen is one diagram with the article's caption and the
 * sentences after it, or a move from the article to find. Then three positions from Lichess
 * (CC0) asked with the topic's task line, the targets ringed on the first two.
 */
import type { Lesson, LessonStep } from '../content/types';

type PositionStep = Extract<LessonStep, { type: 'board' }>;

export type TopicScreen =
  | { kind: 'read'; board: PositionStep; paragraphs: string[]; step: number }
  | { kind: 'ask'; step: number };

/** A board step and the text step after it are one screen to read; a move to find is a screen of its own. */
export function topicScreens(lesson: Lesson): TopicScreen[] {
  const out: TopicScreen[] = [];
  lesson.steps.forEach((s, i) => {
    if (s.type === 'board') out.push({ kind: 'read', board: s, paragraphs: [], step: i });
    else if (s.type === 'try') out.push({ kind: 'ask', step: i });
    else {
      const last = out[out.length - 1];
      if (last?.kind === 'read' && last.paragraphs.length === 0) last.paragraphs = s.paragraphs;
      else throw new Error(`${lesson.id}: text at step ${i + 1} has no diagram before it`);
    }
  });
  return out;
}

/**
 * Where the lesson opens and which guided positions it asks (§6a). A topic back on evidence
 * (its test not passed, or misses in his games) opens on the guided positions, the reading one
 * tap away; positions already met in this lesson are not asked again.
 */
export function topicStart(o: { again: boolean; comeback: boolean; finished: Set<string | null>; lessonId: string }): { start: 'read' | 'guided'; set: 'first' | 'again' } {
  return { start: o.again || o.comeback ? 'guided' : 'read', set: o.finished.has(o.lessonId) ? 'again' : 'first' };
}
