/**
 * Deterministic daily session planner (v1).
 *
 * A study day is four blocks: review 4, learn 6, practice 16, test 4 minutes (scaled for other
 * session lengths; v3, after a first-principles review: more than half the session is
 * practice, led by the learner's own moves in positions from his own games).
 *
 * v4 (ADR-070, from the owner's own three weeks: 12 of 22 days left unfinished, the test
 * reached on 10): when a topic's test is due the test is the second block, straight after
 * review, because it is what moves the course on and it was the part that was not reached.
 * With no test due the order is as before, with mixed unseen positions last. A day can be
 * ended at any point (`endEarly`): what was not reached is planned again by the next day.
 * Rules:
 *  - review is hard-capped at its budget no matter how large the backlog is;
 *  - the learn block is always reserved when a concept is ready, and is never replaced by
 *    review;
 *  - if the next concept only has online lessons and the device is offline, that is said
 *    plainly; an offline lesson is taught instead if one is ready, otherwise the minutes go
 *    to practice (never to substitute text);
 *  - unused minutes flow to practice (review -> apply, learn -> apply).
 */
import type { Attempt, BlockKind, SessionBlock, SessionRecord, StudyBlockKind } from '../db/types';
import { awaitingCheck, checkForSession, type ConceptStatus, nextToLearn } from '../learn/curriculum';
import { DAY_REVIEW } from './review';
import { warmupLength } from './turns';

export const PLANNER_VERSION = 'planner-v6';
/** The practice part: this many positions, then it is done (ADR-085). */
export const PRACTICE_POSITIONS = 8;
export const BLOCK_MINUTES: Record<StudyBlockKind, number> = { review: 4, learn: 6, apply: 16, test: 4 };
export const PLAY_MINUTES = { review: 5, play: 25, reflect: 5 };
export const SESSION_LENGTHS = [10, 15, 20, 30, 45, 60] as const;
/** Why a part was not done on a day that was ended early (ADR-070). */
export const LEFT_FOR_LATER = 'Left for another day.';
/** Said in the plan and over the lesson when a lesson is back after a test that was not passed. */
export const LESSON_AGAIN = 'Its test was not passed.';
/** Also the wording stored in days planned before 2 December 2026. */
/** A lesson back on evidence (a test missed, or his games), said over the lesson. */
export const isComeback = (b: Pick<SessionBlock, 'comeback' | 'notice'>): boolean => !!b.comeback || isLessonAgain(b.notice);
export const isLessonAgain = (notice: string | null | undefined): boolean => notice === LESSON_AGAIN || notice === 'Its test was not passed: the lesson once more, then the test on a later day.';
/** Why a day of the rules has no practice and no test. */
export const RULES_FIRST = 'Positions to solve begin after the rules.';
/** True for a part left out on a day of the rules, also in a day planned before ADR-079 changed the sentence. */
export const isRulesFirst = (reason: string | null | undefined): boolean => reason === RULES_FIRST || reason === 'Positions to solve begin once the rules are read.';
const ORDER: StudyBlockKind[] = ['review', 'learn', 'apply', 'test'];

export function localDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface PlanInput {
  id: string;
  now: number;
  budgetMin: number;
  statuses: ConceptStatus[];
  dueCount: number;
  online: boolean;
  /** Whether the device holds games of the learner's own to ask about (default yes). Without them the practice block does not promise any (ADR-066). */
  ownGames?: boolean;
  /** The person said they are new to chess: the rules come first (ADR-067). */
  newToChess?: boolean;
  /** A learned topic his games bring back (learn/comeback.ts), with the line that says why. */
  comeback?: { conceptId: string; notice: string } | null;
  /** The practice left partway on an earlier day (`carryFrom`): asked first (ADR-085). */
  carry?: Carry | null;
}

/** Practice positions left over from an earlier day, and what they were on. */
export interface Carry {
  left: number;
  conceptId: string | null;
  topic?: true;
}

/**
 * The practice that the last study day stopped partway through (ADR-085): stopped after one
 * position or more and before the last. Only the practice of the day itself is carried, once;
 * what is left of a carried part is not carried again. Days planned before kept a clock and
 * carry nothing.
 */
export function carryFrom(sessions: SessionRecord[], today: string): Carry | null {
  const last = sessions.filter((s) => (s.kind ?? 'study') === 'study' && s.date < today).sort((a, b) => b.createdAt - a.createdAt)[0];
  const apply = last?.blocks.find((b) => b.kind === 'apply' && !b.carry);
  if (!apply?.positions) return null;
  const done = apply.positionsDone ?? 0;
  if (done <= 0 || done >= apply.positions) return null;
  return { left: apply.positions - done, conceptId: apply.conceptId, ...(apply.topic ? { topic: true as const } : {}) };
}

/** Moves of his in a run that count as one position (ADR-093), and the most a run counts. */
export const RUN_MOVES_A_POSITION = 2;
export const RUN_MOST = 3;

/**
 * What one answer is worth in positions (ADR-093): a play-out its moves of his, an opening run its
 * moves past his repertoire, two to a position, rounded up, from 1 to 3; a repertoire move recalled
 * inside a run 0; anything else 1. Read from what is recorded, so nothing new is stored.
 */
export function positionWeight(a: Pick<Attempt, 'exerciseKind' | 'played' | 'themes'>): number {
  const by = (moves: number) => Math.min(RUN_MOST, Math.max(1, Math.ceil(moves / RUN_MOVES_A_POSITION)));
  if (a.exerciseKind === 'playout') return by(Math.ceil(a.played.length / 2));
  if (a.exerciseKind === 'opening-run') {
    const past = Number(a.themes.find((t) => t.startsWith('past:'))?.slice(5));
    return by(Number.isFinite(past) ? past : 1);
  }
  if (a.exerciseKind === 'opening' && a.themes.includes('in-run')) return 0;
  return 1;
}

/** Positions answered in a part that ends on a count (one, or a run's worth, ADR-093); the part is done with the last (ADR-085). */
export function countPosition(s: SessionRecord, i: number, now: number, n = 1): SessionRecord {
  const b = s.blocks[i];
  if (!b?.positions || b.status === 'done' || b.status === 'skipped') return s;
  const done = Math.min(b.positions, (b.positionsDone ?? 0) + n);
  return withBlock(s, i, now, (x) => ({ ...x, positionsDone: done, ...(done >= x.positions! ? { status: 'done' as const } : {}) }));
}

function budgets(totalMin: number): Record<StudyBlockKind, number> {
  const total = totalMin * 60;
  const out = { review: 0, learn: 0, apply: 0, test: 0 };
  let used = 0;
  for (const k of ORDER.slice(0, 3)) {
    out[k] = Math.round((total * BLOCK_MINUTES[k]) / 30 / 30) * 30;
    used += out[k];
  }
  out.test = total - used;
  return out;
}

/**
 * True when unseen puzzles can be selected for the concept (by theme or by opening). A
 * concept checked by endgame play-outs has no such filter; asking the pack for it would
 * return arbitrary puzzles.
 */
export function puzzleBacked(s: ConceptStatus): boolean {
  const a = s.concept.assessment;
  return (a.kind === 'unseen-puzzles' && a.themes.length > 0) || (a.kind === 'opening-puzzles' && a.openings.length > 0);
}

/** Concept to practise when there is nothing newly taught: fewest unseen observations first. */
function practiceFallback(statuses: ConceptStatus[]): ConceptStatus | null {
  const pool = statuses.filter((s) => s.assessable && puzzleBacked(s) && s.prereqsMet);
  return pool.slice().sort((a, b) => a.evidence.n - b.evidence.n || a.concept.order - b.concept.order)[0] ?? null;
}

export function planSession(input: PlanInput): SessionRecord {
  const { statuses, dueCount, online, now } = input;
  const b = budgets(input.budgetMin);
  const block = (kind: StudyBlockKind, over: Partial<SessionBlock>): SessionBlock => ({
    kind, budgetSec: b[kind], spentSec: 0, status: 'pending', conceptId: null, reason: '', notice: null, attemptUuids: [], ...over,
  });

  // Review
  let review: SessionBlock;
  if (dueCount > 0) {
    // A fixed few (ADR-085): the part ends every day, and the rest of the pile waits. The part is
    // the warm-up (ADR-108): two easy positions and the first of them; the practice asks the rest.
    const n = Math.min(dueCount, DAY_REVIEW);
    review = block('review', { positions: warmupLength(n), reviews: n, reason: `${n} position${n === 1 ? '' : 's'} you missed before, from your own games first.` });
  } else {
    b.apply += b.review;
    b.review = 0;
    review = block('review', { budgetSec: 0, status: 'skipped', reason: '' });
  }

  // Learn
  const next = nextToLearn(statuses, { online, newToChess: input.newToChess, now });
  const { deferred, again } = next;
  // A topic back from his games takes the place of a new one (ADR-083 §6a), never of a lesson whose test was missed.
  const back = !again && input.comeback ? statuses.find((s) => s.concept.id === input.comeback!.conceptId && s.offlineLesson) ?? null : null;
  const pick = back ?? next.pick;
  // Said only when it is so: online, a topic whose lessons are linked is passed over for one on the
  // device all the same (nextToLearn), and is there in Course to open (flag of 4 December).
  const deferredNote = deferred && !online ? `“${deferred.concept.title}” needs a connection. Open it from Course when you have one.` : null;
  let learn: SessionBlock;
  if (pick) {
    learn = block('learn', {
      conceptId: pick.concept.id,
      reason: '',
      // Said in the plan and over the lesson, folded or not: the person should know why a lesson they have read is back.
      notice: back ? input.comeback!.notice : again ? LESSON_AGAIN : deferredNote,
      ...(back ? { comeback: 'games' as const } : again ? { comeback: 'test' as const } : {}),
    });
  } else {
    b.apply += b.learn;
    b.learn = 0;
    learn = block('learn', {
      budgetSec: 0,
      status: 'skipped',
      reason: deferred ? '' : 'No new lesson is ready.',
      notice: deferredNote,
    });
  }

  // Apply
  const waiting = awaitingCheck(statuses).filter(puzzleBacked);
  const applyTarget =
    (pick?.assessable && puzzleBacked(pick) ? pick : null) ?? waiting[waiting.length - 1] ?? practiceFallback(statuses);
  const apply = block('apply', {
    positions: PRACTICE_POSITIONS,
    conceptId: applyTarget?.concept.id ?? null,
    // The lesson's topic, asked by its name (ADR-083), when it has a task line.
    ...(applyTarget && applyTarget === pick && applyTarget.concept.task ? { topic: true as const } : {}),
    reason: !applyTarget
      ? 'No concept with practice positions is available yet.'
      : applyTarget === pick
        ? `New positions on today’s lesson${input.ownGames === false ? '' : ', and questions from your own games'}.`
        : applyTarget.stage === 'taught'
          ? `“${applyTarget.concept.title}”: read, not yet tested.`
          : `“${applyTarget.concept.title}”: ${applyTarget.evidence.n} unseen positions so far, the fewest.`,
  });

  // A topic's test that is due today (never on the day of its lesson; see checkForSession).
  const due = checkForSession(statuses, now)?.concept ?? null;
  const test = block('test', {
    budgetSec: b.test,
    conceptId: due?.id ?? null,
    reason: due
      ? `The test on “${due.title}”: positions you have not seen, no hints.`
      : 'Unseen positions across concepts, no hints.',
  });
  apply.budgetSec = b.apply;

  // A day of the rules (ADR-067): until someone new to chess has learned how the pieces move (by
  // moving them, ADR-079), the day is the lesson and nothing else. No position is asked of a person who has not been
  // shown the moves; the lessons that follow can be done on the same day (see the learn block).
  if (pick?.concept.audience === 'new-to-chess') {
    learn.budgetSec = b.learn + b.apply + b.test;
    learn.reason = '';
    for (const later of [apply, test]) Object.assign(later, { budgetSec: 0, status: 'skipped', conceptId: null, reason: RULES_FIRST });
    // No warm-up either: its positions are from the course, and with no practice the other reviews
    // would never be asked. The reviews (a missed try in a rules lesson) are asked in a row, as before ADR-108.
    if (review.reviews !== undefined) {
      review.positions = review.reviews;
      delete review.reviews;
    }
  }

  // Yesterday's practice, stopped partway: its last few come first, before anything new (ADR-085).
  const carried = input.carry && input.carry.left > 0 && pick?.concept.audience !== 'new-to-chess'
    ? [block('apply', {
      carry: true,
      positions: input.carry.left,
      budgetSec: Math.max(30, Math.round((b.apply * input.carry.left) / PRACTICE_POSITIONS / 30) * 30),
      conceptId: input.carry.conceptId,
      ...(input.carry.topic ? { topic: true as const } : {}),
      reason: `Finish yesterday’s ${input.carry.left}.`,
    })]
    : [];

  return {
    id: input.id,
    kind: 'study',
    date: localDate(now),
    createdAt: now,
    updatedAt: now,
    budgetMin: input.budgetMin,
    plannerVersion: PLANNER_VERSION,
    status: 'active',
    blocks: [...carried, ...(due && test.status !== 'skipped' ? [review, test, learn, apply] : [review, learn, apply, test])],
  };
}

/** True when the topic's test is placed before the lesson (planner v4). */
export function testFirst(s: SessionRecord): boolean {
  const t = s.blocks.findIndex((b) => b.kind === 'test' && b.status !== 'skipped');
  const l = s.blocks.findIndex((b) => b.kind === 'learn' || (b.kind === 'apply' && !b.carry));
  return t >= 0 && l >= 0 && t < l && !!s.blocks[t]!.conceptId;
}

/**
 * "Enough for today" (ADR-070): the day is closed where it stands. A part that was begun
 * counts as done; parts not reached are marked as left, and the next day plans them again by
 * itself (a lesson not read is still the next lesson, a test not taken is still due).
 */
export function endEarly(s: SessionRecord, now: number): SessionRecord {
  if (s.status === 'done') return s;
  const blocks = s.blocks.map((b): SessionBlock => {
    if (b.status === 'done' || b.status === 'skipped') return b;
    if (b.status === 'active' && (b.spentSec > 0 || b.attemptUuids.length > 0)) return { ...b, status: 'done' };
    return { ...b, status: 'skipped', reason: LEFT_FOR_LATER };
  });
  return { ...s, blocks, updatedAt: now, status: 'done', endedEarly: true };
}

export function activeBlockIndex(s: SessionRecord): number {
  return s.blocks.findIndex((b) => b.status === 'pending' || b.status === 'active');
}

export function activeBlock(s: SessionRecord): SessionBlock | null {
  return s.blocks[activeBlockIndex(s)] ?? null;
}

function withBlock(s: SessionRecord, i: number, now: number, f: (b: SessionBlock) => SessionBlock): SessionRecord {
  const blocks = s.blocks.map((b, j) => (j === i ? f(b) : b));
  const done = blocks.every((b) => b.status === 'done' || b.status === 'skipped');
  return { ...s, blocks, updatedAt: now, status: done ? 'done' : 'active' };
}

/** Adds active time to a block. */
export function spend(s: SessionRecord, i: number, seconds: number, now: number): SessionRecord {
  return withBlock(s, i, now, (b) => ({ ...b, spentSec: b.spentSec + seconds, status: b.status === 'pending' ? 'active' : b.status }));
}

export function addAttempt(s: SessionRecord, i: number, uuid: string, now: number): SessionRecord {
  return withBlock(s, i, now, (b) => ({ ...b, attemptUuids: [...b.attemptUuids, uuid], status: b.status === 'pending' ? 'active' : b.status }));
}

export function completeBlock(s: SessionRecord, i: number, now: number, how: 'done' | 'skipped' = 'done'): SessionRecord {
  return withBlock(s, i, now, (b) => ({ ...b, status: how }));
}

export function secondsLeft(b: SessionBlock): number {
  return Math.max(0, b.budgetSec - b.spentSec);
}

/**
 * Which concept the next mixed-test position should come from: among assessable concepts
 * whose prerequisites are met (or that were studied), the one with the fewest unseen
 * observations, never the same concept twice in a row. Untested concepts therefore get
 * sampled first, which is how the baseline diagnostic fills in.
 */
export function pickTestConcept(statuses: ConceptStatus[], previousConceptId: string | null): ConceptStatus | null {
  const pool = statuses.filter((s) => s.assessable && s.concept.themes.length > 0 && (s.prereqsMet || s.stage !== 'new'));
  const ranked = pool.slice().sort((a, b) => a.evidence.n - b.evidence.n || a.concept.order - b.concept.order);
  return ranked.find((s) => s.concept.id !== previousConceptId) ?? ranked[0] ?? null;
}

/**
 * A play day: a short warm-up, one deliberate rapid game on the learner's own site, then a
 * written reflection. It replaces the four study blocks for that day; the next new concept
 * simply stays first in line for the next study day. The game block is not cut off by a clock.
 */
export function planPlaySession(input: { id: string; now: number; dueCount: number }): SessionRecord {
  const { now, dueCount } = input;
  const block = (kind: BlockKind, budgetMin: number, reason: string, over: Partial<SessionBlock> = {}): SessionBlock => ({
    kind, budgetSec: budgetMin * 60, spentSec: 0, status: 'pending', conceptId: null, reason, notice: null, attemptUuids: [], ...over,
  });
  return {
    id: input.id,
    kind: 'play',
    date: localDate(now),
    createdAt: now,
    updatedAt: now,
    budgetMin: PLAY_MINUTES.review + PLAY_MINUTES.play + PLAY_MINUTES.reflect,
    plannerVersion: PLANNER_VERSION,
    status: 'active',
    blocks: [
      dueCount > 0
        ? block('review', PLAY_MINUTES.review, `${dueCount} due position${dueCount === 1 ? '' : 's'}.`)
        : block('review', 0, 'Nothing is due.', { status: 'skipped' }),
      block('play', PLAY_MINUTES.play, 'One rapid game, 10 minutes plus 5 seconds a move.'),
      block('reflect', PLAY_MINUTES.reflect, 'Write down the result and the moment the game turned.'),
    ],
  };
}

/** How long after its last change an unfinished session from yesterday still counts as running. */
export const ACROSS_MIDNIGHT_MS = 3 * 3_600_000;

/**
 * The session the Today screen is about. An unfinished session is found by its state, not by
 * the wall-clock date alone, so one that is being used when midnight passes keeps running.
 *  1. an unfinished session of today, or one from yesterday that was still being used within
 *     the last three hours (most recently used first);
 *  2. otherwise the most recent session of today (its summary);
 *  3. otherwise yesterday's session if it was finished after midnight, within the last three hours (its summary);
 *  4. otherwise none: a new day.
 */
export function currentSession(sessions: SessionRecord[], now: number): SessionRecord | null {
  const today = localDate(now);
  const yesterday = localDate(new Date(now).setHours(0, 0, 0, 0) - 1);
  const running = sessions
    .filter((s) => s.status === 'active' && (s.date === today || (s.date === yesterday && now - s.updatedAt <= ACROSS_MIDNIGHT_MS)))
    .sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt);
  if (running[0]) return running[0];
  const ofToday = sessions.filter((s) => s.date === today).sort((a, b) => b.createdAt - a.createdAt)[0];
  if (ofToday) return ofToday;
  // A session started yesterday and finished a moment ago (after midnight): its summary is
  // shown rather than "no session is running".
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  return sessions.filter((s) => s.date === yesterday && s.status === 'done' && s.updatedAt >= midnight && now - s.updatedAt <= ACROSS_MIDNIGHT_MS).sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null;
}

export const PLAY_DAYS_PER_WEEK = 2;
export const STUDY_SESSIONS_BETWEEN_PLAY = 2;

/**
 * Whether today should be a study day or a play day (v1 rule, always overridable):
 * a play day is suggested once two study sessions have been done since the last day with a
 * game, unless games were already played on two days in the previous six.
 *
 * `playedDates` are the local dates of games actually played (fetched from Chess.com). They
 * count as play days whether or not a play session was logged, so the app does not prescribe
 * more games to someone who is already playing.
 */
export function suggestSessionKind(history: SessionRecord[], now: number, playedDates: string[] = []): { kind: 'study' | 'play'; reason: string } {
  const today = localDate(now);
  // A session that was opened and left untouched is not a day of study or play.
  const used = (s: SessionRecord) => s.status === 'done' || s.blocks.some((b) => b.spentSec > 0 || b.attemptUuids.length > 0);
  const sessions = history.filter((s) => s.date < today && used(s));
  const logged = new Set(sessions.filter((s) => s.kind === 'play').map((s) => s.date));
  // One entry per day with a game and no logged play session, placed at the end of that day.
  const fetched = [...new Set(playedDates)].filter((d) => d < today && !logged.has(d));
  const past: { kind: 'study' | 'play'; date: string; at: number }[] = [
    ...sessions.map((s) => ({ kind: s.kind === 'play' ? ('play' as const) : ('study' as const), date: s.date, at: s.createdAt })),
    ...fetched.map((d) => ({ kind: 'play' as const, date: d, at: Number.MAX_SAFE_INTEGER })),
  ].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at));
  const weekAgo = localDate(now - 6 * 86_400_000);
  const recentPlay = new Set(past.filter((s) => s.kind === 'play' && s.date >= weekAgo).map((s) => s.date)).size;
  if (recentPlay >= PLAY_DAYS_PER_WEEK) return { kind: 'study', reason: 'Two play days already this week.' };
  let lastPlay = -1;
  past.forEach((s, i) => {
    if (s.kind === 'play') lastPlay = i;
  });
  const studySince = past.slice(lastPlay + 1).length;
  if (studySince >= STUDY_SESSIONS_BETWEEN_PLAY) {
    return { kind: 'play', reason: `${studySince} study sessions since your last game day.` };
  }
  const need = STUDY_SESSIONS_BETWEEN_PLAY - studySince;
  return { kind: 'study', reason: `Study today; a play day is suggested after ${need} more study session${need === 1 ? '' : 's'}.` };
}
