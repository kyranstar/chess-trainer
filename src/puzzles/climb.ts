/**
 * The climb (ADR-091): an optional run after the day whose best is a fair measure of skill.
 * It starts START under the practice level, rounded to STEP; each position solved makes the
 * next one STEP harder, a miss keeps the height, and the MISSES-th miss ends it. Its number
 * is the highest rating solved. With three misses a climb's result sits near the practice
 * level and swings about 130 points at a steady level (about 450 with one), so a new best
 * means more than a lucky day.
 *
 * Nothing is stored apart from the answers: a climb's answers carry a session id that starts
 * with "climb:", so the best is read from the history every device of an account shares.
 */
import type { Attempt } from '../db/types';

export const CLIMB = { START: -300, STEP: 50, MISSES: 3, WINDOW: 30, FLOOR: 400 };
export const CLIMB_PREFIX = 'climb:';

export const isClimb = (a: Pick<Attempt, 'sessionId'>) => !!a.sessionId?.startsWith(CLIMB_PREFIX);

/** A new climb's id: its day and its start, so two climbs never share one. */
export function climbId(date: string, now: number): string {
  return `${CLIMB_PREFIX}${date}:${now}`;
}

export function climbStart(level: number): number {
  return Math.max(CLIMB.FLOOR, Math.round((level + CLIMB.START) / CLIMB.STEP) * CLIMB.STEP);
}

export interface ClimbState {
  /** How hard the next position is. */
  height: number;
  misses: number;
  /** The highest rating solved, or null before the first solve. */
  top: number | null;
  over: boolean;
}

/** Where a climb stands after its answers so far, oldest first. Skipped positions change nothing. */
export function climbState(start: number, answers: Pick<Attempt, 'outcome' | 'rating'>[]): ClimbState {
  let height = start;
  let misses = 0;
  let top: number | null = null;
  for (const a of answers) {
    if (a.outcome === 'success') {
      top = Math.max(top ?? 0, a.rating ?? height);
      height += CLIMB.STEP;
    } else if (a.outcome === 'fail' || a.outcome === 'assisted') misses++;
  }
  return { height, misses, top, over: misses >= CLIMB.MISSES };
}

export interface ClimbResult {
  id: string;
  top: number;
  ts: number;
}

/** Each climb that solved at least one position: its number and when it was last answered. */
export function climbResults(attempts: Attempt[]): ClimbResult[] {
  const by = new Map<string, ClimbResult>();
  for (const a of attempts) {
    if (!isClimb(a) || a.outcome !== 'success' || a.rating === null) continue;
    const r = by.get(a.sessionId!);
    if (!r) by.set(a.sessionId!, { id: a.sessionId!, top: a.rating, ts: a.ts });
    else {
      r.top = Math.max(r.top, a.rating);
      r.ts = Math.max(r.ts, a.ts);
    }
  }
  return [...by.values()].sort((x, y) => x.ts - y.ts);
}

/** The best climb, leaving out `except` (the one being shown); the earliest wins a tie. */
export function climbBest(attempts: Attempt[], except?: string): ClimbResult | null {
  let best: ClimbResult | null = null;
  for (const r of climbResults(attempts)) if (r.id !== except && (!best || r.top > best.top)) best = r;
  return best;
}
