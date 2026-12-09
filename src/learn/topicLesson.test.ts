import { describe, expect, it } from 'vitest';
import { LESSON_BY_ID } from '../content';
import { topicScreens, topicStart } from './topicLesson';

describe('the topic lesson (ADR-083)', () => {
  it('a diagram and the sentences after it are one screen; the move to find is another', () => {
    const screens = topicScreens(LESSON_BY_ID.get('wikipedia-fork')!);
    expect(screens.map((s) => s.kind)).toEqual(['read', 'ask']);
    expect(screens[0]).toMatchObject({ step: 0, paragraphs: [expect.stringContaining('The attacker usually aims')] });
    expect(screens[1]).toMatchObject({ step: 2 });
  });
  it('a new topic opens on the reading, with the first positions', () => {
    expect(topicStart({ again: false, comeback: false, finished: new Set(), lessonId: 'wikipedia-fork' })).toEqual({ start: 'read', set: 'first' });
  });
  it('a test not passed after this lesson: the guided positions, new ones', () => {
    expect(topicStart({ again: true, comeback: true, finished: new Set(['wikipedia-fork']), lessonId: 'wikipedia-fork' })).toEqual({ start: 'guided', set: 'again' });
  });
  it('back from his games after only the book lesson: the guided positions, the first ones', () => {
    expect(topicStart({ again: false, comeback: true, finished: new Set(['lasker-double-attack']), lessonId: 'wikipedia-fork' })).toEqual({ start: 'guided', set: 'first' });
  });
});
