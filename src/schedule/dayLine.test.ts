import { describe, expect, it } from 'vitest';
import { CONCEPTS } from '../content';
import type { LessonEvent } from '../db/types';
import { conceptStatuses } from '../learn/curriculum';
import { dayLine } from './dayLine';
import { planPlaySession, planSession } from './session';

const T0 = new Date(2026, 11, 2, 9).getTime();
let k = 0;
const ev = (conceptId: string, type: LessonEvent['type'], ts: number): LessonEvent => ({ uuid: `e${++k}`, deviceId: 'd', ts, tzOffsetMin: 0, conceptId, lessonId: null, url: null, type });
const plan = (events: LessonEvent[], over: Partial<Parameters<typeof planSession>[0]> = {}) =>
  planSession({ id: 's', now: T0, budgetMin: 10, statuses: conceptStatuses(CONCEPTS, events, []), dueCount: 0, online: true, ...over });

describe("today's training in a title and a sentence (ADR-069)", () => {
  it('a first day: the topic, one sentence, and the parts that will be done', () => {
    const d = dayLine(plan([], { ownGames: false }), false);
    expect(d.title).toBe('Hanging pieces');
    expect(d.line).toBe('A lesson, then positions to solve.');
    expect(d.parts.map((p) => `${p.label} ${p.minutes}`)).toEqual(['Lesson 2', 'Practice 7', 'Test 1']);
  });

  it('with games of one\'s own, and something due, it says so and shows the review', () => {
    const d = dayLine(plan([], { dueCount: 4, budgetMin: 30 }), true);
    expect(d.line).toBe('A lesson, then positions to solve, some from your own games.');
    expect(d.parts.map((p) => p.label)).toEqual(['Review', 'Lesson', 'Practice', 'Test']);
    expect(d.parts.map((p) => p.minutes)).toEqual([4, 6, 16, 4]);
  });

  it('a lesson that is back says why', () => {
    const id = 'endgame.opposition';
    const d = dayLine(plan([ev(id, 'local-completed', T0 - 10 * 86_400_000), ev(id, 'check-failed', T0 - 86_400_000)]), true);
    expect(d.title).toBe('King and pawn endings: the opposition');
    expect(d.line).toBe('You missed its test, so the lesson is back. Then positions to solve, some from your own games.');
  });

  it('a day of the rules has one part and says that positions come later', () => {
    const d = dayLine(plan([], { newToChess: true }), false);
    expect(d.title).toBe('The board and the men');
    expect(d.line).toContain('The rules come first');
    expect(d.parts.map((p) => p.label)).toEqual(['Lesson']);
  });

  it('with no lesson to teach the day is practice, named by its topic; a play day is a game', () => {
    const all = CONCEPTS.filter((c) => c.localLessons.length || c.links.length).map((c) => ev(c.id, 'local-completed', T0 - 86_400_000));
    const d = dayLine(plan(all), false);
    expect(d.line).toBe('Positions to solve.');
    expect(d.parts.map((p) => p.label)).toEqual(['Practice', 'Test']);
    const play = dayLine(planPlaySession({ id: 'p', now: T0, dueCount: 0 }), true);
    expect(play.title).toBe('A rapid game');
    expect(play.parts.map((p) => p.label)).toEqual(['Game', 'Notes']);
  });
});
