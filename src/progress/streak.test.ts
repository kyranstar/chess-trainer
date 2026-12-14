import { describe, expect, it } from 'vitest';
import type { Attempt } from '../db/types';
import { DAY_POSITIONS, lastDays, REST, restDays, streakOf, trainedDays, weekOf } from './streak';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const answers = (n: number, ts: number, outcome: Attempt['outcome'] = 'success') => Array.from({ length: n }, (_, i) => ({ ts: ts + i * 1000, outcome }) as Attempt);
const done = (date: string) => ({ date, status: 'done' as const });

describe('days trained (ADR-069)', () => {
  it('a day counts when its training was finished, or when five positions were answered on it', () => {
    const days = trainedDays([...answers(DAY_POSITIONS, at(2026, 12, 1)), ...answers(DAY_POSITIONS - 1, at(2026, 12, 2)), ...answers(30, at(2026, 12, 3), 'skipped')], [done('2026-11-29'), { date: '2026-11-30', status: 'active' }]);
    expect([...days].sort()).toEqual(['2026-11-29', '2026-12-01']);
  });

  it('a day closed with "Enough for today" counts by its answers only (ADR-070)', () => {
    const early = { date: '2026-12-02', status: 'done' as const, endedEarly: true };
    expect([...trainedDays(answers(DAY_POSITIONS - 1, at(2026, 12, 2)), [early])]).toEqual([]);
    expect([...trainedDays(answers(DAY_POSITIONS, at(2026, 12, 2)), [early])]).toEqual(['2026-12-02']);
  });

  it('the run ends today, or yesterday while today is still open; a whole day missed ends it', () => {
    const days = new Set(['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01']);
    expect(streakOf(days, at(2026, 12, 1, 20))).toEqual({ current: 4, best: 4, today: true, rest: 0 });
    expect(streakOf(days, at(2026, 12, 2, 8))).toEqual({ current: 4, best: 4, today: false, rest: 0 });
    expect(streakOf(days, at(2026, 12, 3, 8))).toEqual({ current: 0, best: 4, today: false, rest: 0 });
    expect(streakOf(new Set(), at(2026, 12, 3))).toEqual({ current: 0, best: 0, today: false, rest: 0 });
  });

  it('the best run is kept beside the present one, across a month end', () => {
    const days = new Set(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-10', '2026-11-11']);
    expect(streakOf(days, at(2026, 11, 11))).toEqual({ current: 2, best: 5, today: true, rest: 0 });
  });

  it('this week is Monday to Sunday, with today and the days still to come marked', () => {
    // Wednesday 2 December 2026.
    const w = weekOf(new Set(['2026-11-30', '2026-12-01']), at(2026, 12, 2));
    expect(w.map((d) => d.letter).join('')).toBe('MTWTFSS');
    expect(w.map((d) => d.date)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(w.map((d) => d.done)).toEqual([true, true, false, false, false, false, false]);
    expect(w.findIndex((d) => d.today)).toBe(2);
    expect(w.filter((d) => d.future)).toHaveLength(4);
    // A Sunday is the last day of its week, not the first of the next.
    expect(weekOf(new Set(), at(2026, 12, 6)).findIndex((d) => d.today)).toBe(6);
  });

  it('the last four weeks end today', () => {
    const d = lastDays(new Set(['2026-12-02', '2026-11-05']), at(2026, 12, 2));
    expect(d).toHaveLength(28);
    expect(d[27]).toEqual({ date: '2026-12-02', done: true, rest: false, today: true });
    expect(d[0]).toEqual({ date: '2026-11-05', done: true, rest: false, today: false });
  });
});

describe('rest days (ADR-092)', () => {
  const run = (from: string, n: number) => Array.from({ length: n }, (_, i) => {
    const [y, m, d] = from.split('-').map(Number);
    const t = new Date(y!, m! - 1, d! + i, 12);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  });

  it('seven days trained earn one; a missed day uses it and the run goes on without counting it', () => {
    // Nov 1 to 7 trained, Nov 8 missed, Nov 9 trained.
    const days = new Set([...run('2026-11-01', 7), '2026-11-09']);
    expect(streakOf(days, at(2026, 11, 7, 20))).toMatchObject({ current: 7, rest: 1 });
    expect(streakOf(days, at(2026, 11, 9, 20))).toEqual({ current: 8, best: 8, today: true, rest: 0 });
    expect([...restDays(days, at(2026, 11, 9)).rests]).toEqual(['2026-11-08']);
    expect(weekOf(days, at(2026, 11, 9)).map((d) => d.rest)).toEqual([false, false, false, false, false, false, false]);
    expect(weekOf(days, at(2026, 11, 8)).find((d) => d.date === '2026-11-08')).toMatchObject({ rest: false, today: true });
  });

  it('with none held, a missed day ends the run as before; six days earn nothing', () => {
    const days = new Set([...run('2026-11-01', 6), '2026-11-08']);
    expect(restDays(days, at(2026, 11, 8)).rests.size).toBe(0);
    expect(streakOf(days, at(2026, 11, 8, 20))).toEqual({ current: 1, best: 6, today: true, rest: 0 });
  });

  it('at most two are held, and two missed days in a row can use both', () => {
    const days = new Set([...run('2026-11-01', 21), '2026-11-24']);
    expect(restDays(days, at(2026, 11, 21)).held).toBe(REST.HOLD);
    expect(streakOf(days, at(2026, 11, 24, 20))).toEqual({ current: 22, best: 22, today: true, rest: 0 });
    expect([...restDays(days, at(2026, 11, 24)).rests]).toEqual(['2026-11-22', '2026-11-23']);
    // A third missed day ends it.
    const broken = new Set([...run('2026-11-01', 21), '2026-11-25']);
    expect(streakOf(broken, at(2026, 11, 25, 20))).toMatchObject({ current: 1, best: 21 });
    // And its first two days are not drawn as rest days: they did not keep the run.
    expect(restDays(broken, at(2026, 11, 25)).rests.size).toBe(0);
  });

  it('today is never used: it is still open', () => {
    const days = new Set(run('2026-11-01', 7));
    expect(streakOf(days, at(2026, 11, 8, 9))).toEqual({ current: 7, best: 7, today: false, rest: 1 });
    expect(restDays(days, at(2026, 11, 8, 9)).rests.size).toBe(0);
    // The next morning the missed day has used it, and the 28 days show it.
    expect(streakOf(days, at(2026, 11, 9, 9))).toEqual({ current: 7, best: 7, today: false, rest: 0 });
    expect(lastDays(days, at(2026, 11, 9)).find((d) => d.date === '2026-11-08')).toMatchObject({ rest: true, done: false });
  });
});
