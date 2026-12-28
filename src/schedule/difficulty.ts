import type { SessionRecord } from '../db/types';

// Persist the same values as ADR-106/111. A preference without a date predates the daily reset.
export const DIFFICULTY_KEY = 'world.route';
export type PracticeDifficulty = NonNullable<SessionRecord['route']>;
export const HARDER_POINTS = 100;

export function difficultyToday(saved: unknown, today: string): PracticeDifficulty {
  return saved && typeof saved === 'object' && 'date' in saved && saved.date === today &&
    'route' in saved && saved.route === 'bridge' ? 'bridge' : 'ferry';
}

/** Applies only when selecting new practice puzzles. Warm-ups and tests keep their own targets. */
export const practiceOffset = (difficulty: SessionRecord['route']) => difficulty === 'bridge' ? HARDER_POINTS : 0;
