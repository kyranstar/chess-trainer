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
 * today is still open: a run is not lost until a whole day has passed without training, or
 * two or more while rest days are held (ADR-092, below).
 * Nothing is stored; it is read from the answers and the sessions.
 */
import type { Attempt, SessionRecord } from '../db/types';
import { localDate, positionWeight } from '../schedule/session';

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
    // A run counts what it is worth in positions, a repertoire move recalled inside it nothing (ADR-093).
    answered.set(d, (answered.get(d) ?? 0) + positionWeight(a));
  }
  for (const [d, n] of answered) if (n >= DAY_POSITIONS) days.add(d);
  return days;
}

const dayBefore = (date: string, n = 1): string => {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y!, m! - 1, d! - n, 12).getTime());
};

/**
 * Rest days (ADR-092): one is earned for each REST.EVERY days trained in a run, and at most
 * REST.HOLD are held. A whole day missed while one is held uses it by itself and the run goes
 * on; with none held a missed day ends the run as before. Today is never used: it is still
 * open. A rest day keeps a run going without adding to its count. Nothing is stored: rest days
 * are worked out from the days trained, so every device agrees.
 */
export const REST = { EVERY: 7, HOLD: 2 };

export function restDays(days: Set<string>, now: number): { rests: Set<string>; held: number } {
  const rests = new Set<string>();
  let held = 0;
  let since = 0;
  const today = localDate(now);
  const first = [...days].sort()[0];
  if (!first) return { rests, held };
  // The rest days of a gap are marked only if the run lived through it: a gap longer than the
  // rests held ends the run, and its first days were not saved.
  let gap: string[] = [];
  const keep = () => {
    for (const g of gap) rests.add(g);
    gap = [];
  };
  for (let d = first; d <= today; d = dayBefore(d, -1)) {
    if (days.has(d)) {
      keep();
      if (++since === REST.EVERY) {
        since = 0;
        held = Math.min(REST.HOLD, held + 1);
      }
    } else if (d === today) break;
    else if (held > 0) {
      held--;
      gap.push(d);
    } else {
      gap = [];
      since = 0;
    }
  }
  keep();
  return { rests, held };
}

export interface Streak {
  /** Days trained in the run ending today or (today still open) yesterday; rest days in it are not counted. */
  current: number;
  /** The longest run there has been, counted the same way. */
  best: number;
  /** Today is one of them. */
  today: boolean;
  /** Rest days held now. */
  rest: number;
}

export function streakOf(days: Set<string>, now: number): Streak {
  const today = localDate(now);
  const { rests, held } = restDays(days, now);
  const kept = (d: string) => days.has(d) || rests.has(d);
  let current = 0;
  for (let d = days.has(today) ? today : dayBefore(today); kept(d); d = dayBefore(d)) if (days.has(d)) current++;
  let best = 0;
  for (const d of days) {
    // Counted from the first day of each run only.
    if (kept(dayBefore(d))) continue;
    let n = 0;
    for (let x = d; kept(x); x = dayBefore(x, -1)) if (days.has(x)) n++;
    best = Math.max(best, n);
  }
  return { current, best: Math.max(best, current), today: days.has(today), rest: current > 0 ? held : 0 };
}

export interface WeekDay { date: string; letter: string; done: boolean; rest: boolean; today: boolean; future: boolean }

/** This week, Monday first. */
export function weekOf(days: Set<string>, now: number): WeekDay[] {
  const today = localDate(now);
  const { rests } = restDays(days, now);
  const dow = (new Date(now).getDay() + 6) % 7; // Monday = 0
  return Array.from({ length: 7 }, (_, i) => {
    const date = dayBefore(today, dow - i);
    return { date, letter: 'MTWTFSS'[i]!, done: days.has(date), rest: rests.has(date), today: date === today, future: date > today };
  });
}

/** The last `n` days, oldest first, today last. */
export function lastDays(days: Set<string>, now: number, n = 28): { date: string; done: boolean; rest: boolean; today: boolean }[] {
  const today = localDate(now);
  const { rests } = restDays(days, now);
  return Array.from({ length: n }, (_, i) => {
    const date = dayBefore(today, n - 1 - i);
    return { date, done: days.has(date), rest: rests.has(date), today: date === today };
  });
}
