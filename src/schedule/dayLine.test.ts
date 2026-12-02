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

  it('a test that is due leads the day, before the new lesson, and the parts say which are done (ADR-070)', () => {
    const first = CONCEPTS.find((c) => !c.audience)!;
    const d = dayLine(plan([ev(first.id, 'local-completed', T0 - 2 * 86_400_000)], { dueCount: 3, budgetMin: 15 }), true);
    expect(d.line).toBe(`First the test on “${first.title}”. Then a lesson and positions to solve, some from your own games.`);
    expect(d.title).not.toBe(first.title); // the title is the day's new lesson
    expect(d.parts.map((p) => `${p.label} ${p.minutes}`)).toEqual(['Review 2', 'Test 2', 'Lesson 3', 'Practice 8']);
    expect(d.parts.every((p) => !p.done)).toBe(true);
  });

  it('a day of the rules has one part and says that positions come later', () => {
    const d = dayLine(plan([], { newToChess: true }), false);
    expect(d.title).toBe('The king, rook, bishop and queen');
    expect(d.line).toBe('The rules come first: you learn them by moving the pieces.');
    expect(d.parts.map((p) => p.label)).toEqual(['Lesson']);
  });

  it('with no lesson to teach the day is practice, named by its topic; a play day is a game', () => {
    const all = CONCEPTS.filter((c) => c.localLessons.length || c.links.length).map((c) => ev(c.id, 'local-completed', T0 - 86_400_000));
    // Read yesterday, so a test is due: it leads the day and is named (ADR-070).
    const d = dayLine(plan(all), false);
    expect(d.line).toBe('First the test on “Hanging pieces”. Then positions to solve.');
    expect(d.parts.map((p) => p.label)).toEqual(['Test', 'Practice']);
    // Everything passed and fresh: no test is due, and the day is practice with mixed positions last.
    const passed = CONCEPTS.map((c) => ev(c.id, 'check-passed', T0 - 86_400_000));
    const e = dayLine(plan(passed), false);
    expect(e.line).toBe('Positions to solve.');
    expect(e.parts.map((p) => p.label)).toEqual(['Practice', 'Test']);
    const play = dayLine(planPlaySession({ id: 'p', now: T0, dueCount: 0 }), true);
    expect(play.title).toBe('A rapid game');
    expect(play.parts.map((p) => p.label)).toEqual(['Game', 'Notes']);
  });
});
