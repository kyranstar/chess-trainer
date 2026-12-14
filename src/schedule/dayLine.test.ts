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
  it('a first day: the topic and the parts that will be done, with no sentence repeating them', () => {
    const d = dayLine(plan([], { ownGames: false }));
    expect(d.title).toBe('Hanging pieces');
    expect(d.line).toBe('');
    expect(d.parts.map((p) => `${p.label} ${p.minutes}`)).toEqual(['Lesson 2', 'Practice 7', 'Test 1']);
  });

  it('with something due the parts show the warm-up', () => {
    const d = dayLine(plan([], { dueCount: 4, budgetMin: 30 }));
    expect(d.line).toBe('');
    expect(d.parts.map((p) => p.label)).toEqual(['Warm-up', 'Lesson', 'Practice', 'Test']);
    expect(d.parts.map((p) => p.minutes)).toEqual([4, 6, 16, 4]);
  });

  it('a lesson that is back says why', () => {
    const id = 'endgame.opposition';
    const d = dayLine(plan([ev(id, 'local-completed', T0 - 10 * 86_400_000), ev(id, 'check-failed', T0 - 86_400_000)]));
    expect(d.title).toBe('King and pawn endings: the opposition');
    expect(d.line).toBe('Its test was missed: the lesson again.');
  });

  it('a test that is due leads the day, before the new lesson, and the parts say which are done (ADR-070)', () => {
    const first = CONCEPTS.find((c) => !c.audience)!;
    const d = dayLine(plan([ev(first.id, 'local-completed', T0 - 2 * 86_400_000)], { dueCount: 3, budgetMin: 15 }));
    expect(d.line).toBe(`First the test on “${first.title}”.`);
    expect(d.title).not.toBe(first.title); // the title is the day's new lesson
    expect(d.parts.map((p) => `${p.label} ${p.minutes}`)).toEqual(['Warm-up 2', 'Test 2', 'Lesson 3', 'Practice 8']);
    expect(d.parts.every((p) => !p.done)).toBe(true);
  });

  it('a topic back from his games says why, with the numbers (ADR-083 §6a)', () => {
    const fork = 'tactics.double-attack';
    const d = dayLine(plan([ev(fork, 'local-completed', T0 - 20 * 86_400_000), ev(fork, 'check-passed', T0 - 19 * 86_400_000)], { comeback: { conceptId: fork, notice: '3 forks missed in your last 20 games.' } }));
    expect(d.title).toBe('Double attack and fork');
    expect(d.line).toBe('3 forks missed in your last 20 games.');
  });

  it('a day of the rules has one part', () => {
    const d = dayLine(plan([], { newToChess: true }));
    expect(d.title).toBe('The king, rook, bishop and queen');
    expect(d.line).toBe('');
    expect(d.parts.map((p) => p.label)).toEqual(['Lesson']);
  });

  it('with no lesson to teach the day is practice, named by its topic; a play day is a game', () => {
    const all = CONCEPTS.filter((c) => c.localLessons.length || c.links.length).map((c) => ev(c.id, 'local-completed', T0 - 86_400_000));
    // Read yesterday, so a test is due: it leads the day and is named (ADR-070).
    const d = dayLine(plan(all));
    expect(d.line).toBe('First the test on “Hanging pieces”.');
    expect(d.parts.map((p) => p.label)).toEqual(['Test', 'Practice']);
    // Everything passed and fresh: no test is due, and the day is practice with mixed positions last.
    const passed = CONCEPTS.map((c) => ev(c.id, 'check-passed', T0 - 86_400_000));
    const e = dayLine(plan(passed));
    expect(e.line).toBe('');
    expect(e.parts.map((p) => p.label)).toEqual(['Practice', 'Test']);
    const play = dayLine(planPlaySession({ id: 'p', now: T0, dueCount: 0 }));
    expect(play.title).toBe('A rapid game');
    expect(play.parts.map((p) => p.label)).toEqual(['Game', 'Notes']);
  });
});
