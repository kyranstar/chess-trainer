/**
 * The day's result, to share (ADR-089). One row of marks per part of the day, in the order the
 * day runs (warm-up, review, lesson, practice, test), one mark per answer in the order given; the count
 * right first time; the run of days; and the hardest Lichess puzzle solved, the only position
 * that may go on the card (never one from the person's own games). Misses stay on it.
 */
import type { Attempt, AttemptContext, SessionRecord } from '../db/types';
import { localDate } from '../schedule/session';

export type Mark = 'hit' | 'help' | 'miss';
export type Part = 'warm-up' | 'review' | 'lesson' | 'practice' | 'test';
export interface DayRow { part: Part; marks: Mark[] }
export interface DayCard {
  /** Local date, YYYY-MM-DD. */
  date: string;
  rows: DayRow[];
  right: number;
  total: number;
  /** Days in a row, shown from 2. */
  streak: number;
  /** Lichess puzzle id (without the "lichess:" prefix) and its rating. */
  hardest: { id: string; rating: number } | null;
}

export const PARTS: Part[] = ['warm-up', 'review', 'lesson', 'practice', 'test'];
const PART_OF: Record<AttemptContext, Part> = { review: 'review', lesson: 'lesson', apply: 'practice', practice: 'practice', test: 'test', check: 'test', diagnostic: 'test', warmup: 'warm-up' };
export const ROW_LENGTH = 10;
export const STREAK_FROM = 2;

export function markOf(a: Attempt): Mark | null {
  if (a.outcome === 'success') return 'hit';
  if (a.outcome === 'assisted') return 'help';
  if (a.outcome === 'fail') return 'miss';
  return null;
}

export function dayCard(attempts: Attempt[], o: { date: string; streak: number }): DayCard {
  const answered = attempts.filter((a) => markOf(a) !== null).sort((a, b) => a.ts - b.ts);
  const rows = PARTS.map((part) => ({ part, marks: answered.filter((a) => PART_OF[a.context] === part).map((a) => markOf(a)!) })).filter((r) => r.marks.length > 0);
  let hardest: DayCard['hardest'] = null;
  for (const a of answered) {
    if (a.exerciseKind !== 'puzzle' || a.outcome !== 'success' || a.rating === null || !a.exerciseId.startsWith('lichess:')) continue;
    if (!hardest || a.rating > hardest.rating) hardest = { id: a.exerciseId.slice(8), rating: a.rating };
  }
  return { date: o.date, rows, right: answered.filter((a) => a.outcome === 'success').length, total: answered.length, streak: o.streak, hardest };
}

export const SQUARE: Record<Mark, string> = { hit: '\u{1F7E9}', help: '\u{1F7E8}', miss: '⬛' };

/** "Dec 8", from a local date, the same on every device. */
export function cardDate(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** The facts line under the grid: "17 of 25 · hardest solved 1605 · 3 days in a row". */
export function factsLine(card: DayCard): string {
  const parts = [`${card.right} of ${card.total}`];
  if (card.hardest) parts.push(`hardest solved ${card.hardest.rating}`);
  if (card.streak >= STREAK_FROM) parts.push(`${card.streak} days in a row`);
  return parts.join(' · ');
}

/** Rows of at most ten marks; a part's name follows its first line. */
export function gridLines(card: DayCard): { marks: Mark[]; part: Part | null }[] {
  const out: { marks: Mark[]; part: Part | null }[] = [];
  for (const r of card.rows) for (let i = 0; i < r.marks.length; i += ROW_LENGTH) out.push({ marks: r.marks.slice(i, i + ROW_LENGTH), part: i === 0 ? r.part : null });
  return out;
}

export function shareText(card: DayCard, url: string): string {
  const grid = gridLines(card).map((l) => l.marks.map((m) => SQUARE[m]).join('') + (l.part ? ` ${l.part}` : ''));
  return [`Chess Trainer · ${cardDate(card.date)}`, ...grid, factsLine(card), url].join('\n');
}

/**
 * What "Share today" sends (ADR-111): every answer of today, the same ones that make the day
 * count, climbs and "Just practise" included, under today's date. A session begun before
 * midnight shares its answers of today. With none today yet (a finished day looked at after
 * midnight), the session's own answers under its own date.
 */
export function shareOfDay(attempts: Attempt[], session: SessionRecord, sessionIds: Set<string>, now: number): { attempts: Attempt[]; date: string } {
  const today = localDate(now);
  const ofToday = attempts.filter((a) => localDate(a.ts) === today);
  if (ofToday.some((a) => a.outcome !== 'skipped')) return { attempts: ofToday, date: today };
  return { attempts: attempts.filter((a) => sessionIds.has(a.uuid) || a.sessionId === session.id), date: session.date };
}
