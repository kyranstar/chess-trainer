import { describe, expect, it } from 'vitest';
import { addAnswer, FIRST_QUESTIONS, furtherOpen, furthest, type StepAnswer, stepsProgress } from './stepsProgress';

const many = (q: string, right: number, wrong: number, from = 0): StepAnswer[] => [
  ...Array.from({ length: wrong }, (_, i) => [q, 0, from + i] as StepAnswer),
  ...Array.from({ length: right }, (_, i) => [q, 1, from + wrong + i] as StepAnswer),
];

describe('when a further question opens (ADR-072)', () => {
  it('nothing answered: closed, and every question stands at none', () => {
    expect(furtherOpen(undefined)).toBe(false);
    expect(stepsProgress([])).toEqual({ attack: { ok: 0, n: 0 }, guard: { ok: 0, n: 0 }, checks: { ok: 0, n: 0 }, captures: { ok: 0, n: 0 } });
  });

  it('opens when each of the four questions is right 8 of its last 10; nine answers are not ten', () => {
    const all = FIRST_QUESTIONS.flatMap((q) => many(q, 8, 2));
    expect(furtherOpen(all)).toBe(true);
    expect(furtherOpen(FIRST_QUESTIONS.flatMap((q) => many(q, 9, 0)))).toBe(false);
    // One question at 7 of 10 keeps it closed, and is the one named.
    const short = [...FIRST_QUESTIONS.filter((q) => q !== 'guard').flatMap((q) => many(q, 10, 0)), ...many('guard', 7, 3)];
    expect(furtherOpen(short)).toBe(false);
    expect(furthest(short)).toEqual({ question: 'guard', ok: 7, n: 10 });
  });

  it('only the last ten of a question count: old misses fall away', () => {
    const list = FIRST_QUESTIONS.flatMap((q) => [...many(q, 0, 10), ...many(q, 10, 0, 100)]);
    expect(stepsProgress(list).attack).toEqual({ ok: 10, n: 10 });
    expect(furtherOpen(list)).toBe(true);
  });

  it('answers are added newest last and the list is bounded', () => {
    let list: StepAnswer[] | undefined;
    for (let i = 0; i < 200; i++) list = addAnswer(list, 'checks', i % 2 === 0, i);
    expect(list).toHaveLength(120);
    expect(list![119]).toEqual(['checks', 0, 199]);
  });
});
