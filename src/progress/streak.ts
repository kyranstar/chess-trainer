/**
 * Days trained, and the run of them (owner, 2026-12-01, ADR-069: "give people indications of
 * their progress/gamification"; of the four signals offered he chose all four, this one first).
 *
 * A day counts when the day's training was finished (all of it: a day closed early with
 * "Enough for today" counts by its answers only, ADR-070), or when DAY_POSITIONS positions were
 * answered on it (a couple of minutes of practice: someone who only ever uses "Just practise"
 * trains too, and one stray answer is not a day). A day is the local
 * day of the device reading it, as everywhere in Progress.
 *
 * The run is the number of counted days in a row ending today, or ending yesterday while
 * today is still open: a run is not lost until a whole day has passed without training.
 * Nothing is stored; it is read from the answers and the sessions.
 */
import type { Attempt, SessionRecord } from '../db/types';
import { localDate } from '../schedule/session';

/** Positions answered on a day that make it a day trained without a finished session. */
export const DAY_POSITIONS = 5;

/** The local dates that count as trained. */
export function trainedDays(attempts: Attempt[], sessions: Pick<SessionRecord, 'date' | 'status' | 'endedEarly'>[]): Set<string> {
  const days = new Set<string>();
  for (const s of sessions) if (s.status === 'done' && !s.endedEarly) days.add(s.date);
  const answered = new Map<string, number>();
  for (const a of attempts) {
    if (a.outcome === 'skipped') continue;
    const d = localDate(a.ts);
    answered.set(d, (answered.get(d) ?? 0) + 1);
  }
  for (const [d, n] of answered) if (n >= DAY_POSITIONS) days.add(d);
  return days;
}

const dayBefore = (date: string, n = 1): string => {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y!, m! - 1, d! - n, 12).getTime());
};

export interface Streak {
  /** Days in a row, ending today or (today still open) yesterday. */
  current: number;
  /** The longest run there has been. */
  best: number;
  /** Today is one of them. */
  today: boolean;
}

export function streakOf(days: Set<string>, now: number): Streak {
  const today = localDate(now);
  let current = 0;
  for (let d = days.has(today) ? today : dayBefore(today); days.has(d); d = dayBefore(d)) current++;
  let best = 0;
  for (const d of days) {
    // Counted from the first day of each run only.
    if (days.has(dayBefore(d))) continue;
    let n = 0;
    for (let x = d; days.has(x); x = dayBefore(x, -1)) n++;
    best = Math.max(best, n);
  }
  return { current, best: Math.max(best, current), today: days.has(today) };
}

export interface WeekDay { date: string; letter: string; done: boolean; today: boolean; future: boolean }

/** This week, Monday first. */
export function weekOf(days: Set<string>, now: number): WeekDay[] {
  const today = localDate(now);
  const dow = (new Date(now).getDay() + 6) % 7; // Monday = 0
  return Array.from({ length: 7 }, (_, i) => {
    const date = dayBefore(today, dow - i);
    return { date, letter: 'MTWTFSS'[i]!, done: days.has(date), today: date === today, future: date > today };
  });
}

/** The last `n` days, oldest first, today last. */
export function lastDays(days: Set<string>, now: number, n = 28): { date: string; done: boolean; today: boolean }[] {
  const today = localDate(now);
  return Array.from({ length: n }, (_, i) => {
    const date = dayBefore(today, n - 1 - i);
    return { date, done: days.has(date), today: date === today };
  });
}
