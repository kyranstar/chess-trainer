/**
 * Spaced review of exercises the learner has already seen, using FSRS (ts-fsrs).
 *
 * Review state is DERIVED: it is a pure fold over the immutable attempt log, so it can be
 * rebuilt at any time (after restore, or after a scheduler version change) without
 * touching history. Review results never feed the "unseen" accuracy metric.
 *
 * Policy v1:
 *  - puzzles and own-game "game sense" questions enter the queue on their first non-success;
 *  - lesson examples, repertoire moves, endgame starts and own-game drills always enter the queue;
 *  - success -> Good; fail or assisted -> Again; skipped -> no change;
 *  - no same-day learning steps: an item is never due again on the day it was seen, so a
 *    review always tests recall after at least one night, not short-term rehearsal.
 *
 * Policy v3: a position from the learner's own games has one schedule, whichever exercise
 * asked about it (see ./position.ts). It comes back in the form it was last answered in.
 */
import { type Card, createEmptyCard, fsrs, FSRSVersion, generatorParameters, type Grade, Rating } from 'ts-fsrs';
import type { Attempt, ReviewState, SerializedCard } from '../db/types';
import { reviewKey } from './position';

/** A recalled item leaves active review once the gap before a successful recall reaches this many days. */
export const GRADUATE_AFTER_DAYS = 14;
/** Misses after which an item is set aside. */
export const SET_ASIDE_AFTER_MISSES = 4;
/**
 * A puzzle from the pack leaves the queue once it has been solved this many times in a row in
 * review (ADR-085): the owner's pile held 101 puzzles, many of them solved again and again.
 * Positions from his own games, lesson examples and endings stay until they graduate.
 */
export const PUZZLE_SOLVED_TIMES = 3;
/** The review part of the day: this many positions, then it is done (ADR-085). */
export const DAY_REVIEW = 5;

/** Clean runs, on different days, that retire a play-out (ADR-086). */
export const PLAYOUT_CLEAN_TIMES = 2;
export const SCHEDULER_VERSION = `review-v4/ts-fsrs-${FSRSVersion}`;

const scheduler = fsrs(
  generatorParameters({ request_retention: 0.9, maximum_interval: 365, enable_fuzz: false, enable_short_term: false }),
);

function serialize(card: Card): SerializedCard {
  return {
    due: card.due.getTime(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review ? card.last_review.getTime() : null,
  };
}

function deserialize(c: SerializedCard): Card {
  return {
    ...c,
    due: new Date(c.due),
    last_review: c.last_review === null ? undefined : new Date(c.last_review),
  };
}

function gradeOf(a: Attempt): Grade | null {
  if (a.outcome === 'skipped') return null;
  return a.outcome === 'success' ? Rating.Good : Rating.Again;
}

export function applyAttempt(state: ReviewState | undefined, a: Attempt): ReviewState | undefined {
  const grade = gradeOf(a);
  if (grade === null) return state;
  const recall = a.exerciseKind === 'opening';
  // Admission: only something missed is worth review minutes. A repertoire move is the one
  // exception, because recalling it on schedule is the whole exercise.
  if (!state && !recall && a.outcome === 'success') return undefined;
  const now = new Date(a.ts);
  const card = state ? deserialize(state.card) : createEmptyCard(now);
  const next = scheduler.next(card, now, grade).card;
  const key = reviewKey(a.exerciseId);
  const out: ReviewState = { itemId: key, algo: SCHEDULER_VERSION, due: next.due.getTime(), card: serialize(next), lastAttemptUuid: a.uuid };
  if (key !== a.exerciseId) out.ask = a.exerciseId;
  out.streak = a.outcome === 'success' ? (state?.streak ?? 0) + 1 : 0;
  if (!recall) {
    // Graduation: recalled after two weeks or more. The item leaves active review (its history
    // stays; a later miss brings it back). This says nothing about the skill being mastered.
    if (a.outcome === 'success' && (a.daysSinceLast ?? 0) >= GRADUATE_AFTER_DAYS) out.retired = 'graduated';
    // A pack puzzle solved again and again: it has nothing more to teach (ADR-085).
    else if (a.outcome === 'success' && key.startsWith('lichess:') && out.streak >= PUZZLE_SOLVED_TIMES) out.retired = 'graduated';
    // A play-out from his game run clean twice, on different days (ADR-086).
    // An opening run that went wrong, run clean twice on different days (ADR-087).
    else if (a.outcome === 'success' && (key.startsWith('playout:') || key.startsWith('orun:')) && out.streak >= PLAYOUT_CLEAN_TIMES && (a.daysSinceLast ?? 0) >= 1) out.retired = 'graduated';
    // Set aside: missed again and again. Daily repetition is not helping; it stops coming back.
    else if (a.outcome !== 'success' && next.lapses + 1 >= SET_ASIDE_AFTER_MISSES /* the miss that put it in the queue is not counted as a lapse */) out.retired = 'set-aside';
  }
  return out;
}

/** Rebuilds every review state from the log. Order of the input does not matter. */
export function rebuildReviewStates(attempts: Attempt[]): Map<string, ReviewState> {
  const sorted = [...attempts].sort((x, y) => x.ts - y.ts || (x.uuid < y.uuid ? -1 : x.uuid > y.uuid ? 1 : 0));
  const out = new Map<string, ReviewState>();
  for (const a of sorted) {
    const key = reviewKey(a.exerciseId);
    const next = applyAttempt(out.get(key), a);
    if (next) out.set(key, next);
  }
  return out;
}

/** Last millisecond of the local calendar day that contains `ts`. */
export function endOfLocalDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

/**
 * Due means "due today": the scheduler works in whole days, so an item missed yesterday
 * evening belongs to today's review from the morning on, not only after the same clock time.
 */
export function isDue(state: Pick<ReviewState, 'due'>, now: number): boolean {
  return state.due <= endOfLocalDay(now);
}

/**
 * Repertoire drills used to be identified by the position alone (`opening:<side>|<key>`).
 * The chosen move is now part of the id, so those older states can no longer be matched to
 * a drill. They stay in the log (attempts are never rewritten) but are not offered again;
 * the position is simply recalled once more under its new id.
 */
export function isLegacyOpeningId(itemId: string): boolean {
  return itemId.startsWith('opening:') && !/:[a-h][1-8][a-h][1-8][qrbn]?$/.test(itemId);
}

export function dueItems(states: ReviewState[], now: number): ReviewState[] {
  return states.filter((s) => isDue(s, now) && !s.retired && !isLegacyOpeningId(s.itemId)).sort((a, b) => a.due - b.due || (a.itemId < b.itemId ? -1 : 1));
}

/** A position from the learner's own games, in whatever form it is asked. */
export const isOwnGameItem = (itemId: string): boolean => /^(pos|move|sense|game|playout|orun):/.test(itemId);

/**
 * The day's review (ADR-085): a fixed few, so the part ends every day. Positions from his own
 * games first (that is where his rating is lost), longest overdue first; then whatever is
 * closest to being forgotten by FSRS's own prediction. The rest of the pile waits.
 * `due` is what `dueItems` returns.
 */
export function dayReview(due: ReviewState[], now: number, n = DAY_REVIEW): ReviewState[] {
  const own = due.filter((s) => isOwnGameItem(s.itemId)).sort((a, b) => a.due - b.due || (a.itemId < b.itemId ? -1 : 1));
  const rest = due
    .filter((s) => !isOwnGameItem(s.itemId))
    .map((s) => ({ s, r: predictedRecall(s, now) }))
    .sort((a, b) => a.r - b.r || a.s.due - b.s.due || (a.s.itemId < b.s.itemId ? -1 : 1))
    .map((x) => x.s);
  return [...own, ...rest].slice(0, n);
}

/** FSRS's predicted probability of recall for an item at `now` (0..1). */
export function predictedRecall(state: ReviewState, now: number): number {
  return scheduler.get_retrievability(deserialize(state.card), new Date(now), false);
}

export interface Calibration {
  schedulerVersion: string;
  n: number;
  /** Mean recall probability the scheduler predicted at the moment of each scheduled review. */
  predicted: number | null;
  /** Share of those reviews that were actually recalled. */
  observed: number | null;
  rows: { uuid: string; itemId: string; ts: number; predicted: number; recalled: boolean }[];
}

/**
 * Baseline for judging the scheduler: replay the attempt log, and at every scheduled review
 * compare the recall probability FSRS predicted just before it with what happened. Any
 * future scheduler version can be put through the same replay on the same log.
 */
export function reviewCalibration(attempts: Attempt[], since?: number): Calibration {
  const sorted = [...attempts].sort((x, y) => x.ts - y.ts || (x.uuid < y.uuid ? -1 : x.uuid > y.uuid ? 1 : 0));
  const states = new Map<string, ReviewState>();
  const rows: Calibration['rows'] = [];
  for (const a of sorted) {
    const key = reviewKey(a.exerciseId);
    const before = states.get(key);
    if (before && a.scheduledReview && a.outcome !== 'skipped' && (since === undefined || a.ts >= since)) {
      rows.push({ uuid: a.uuid, itemId: a.exerciseId, ts: a.ts, predicted: predictedRecall(before, a.ts), recalled: a.outcome === 'success' });
    }
    const next = applyAttempt(before, a);
    if (next) states.set(key, next);
  }
  const n = rows.length;
  return {
    schedulerVersion: SCHEDULER_VERSION,
    n,
    predicted: n ? rows.reduce((t, r) => t + r.predicted, 0) / n : null,
    observed: n ? rows.filter((r) => r.recalled).length / n : null,
    rows,
  };
}
