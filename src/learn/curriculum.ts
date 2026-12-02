/**
 * Curriculum state, derived from lesson events and attempts (nothing is stored).
 *
 *   new -> started -> taught -> demonstrated
 *
 *  - "taught" means a local lesson was finished, or the learner SAID they finished a linked
 *    lesson. Opening a link proves nothing.
 *  - "demonstrated" requires passing an independent check on unseen positions. Passing it
 *    without a lesson is a pre-test skip.
 *  - Evidence (unseen accuracy on the concept's themes) is reported separately from the
 *    stage, and "untested" is never shown as weak.
 */
import { conceptOpenings, conceptThemes, hasAssessment } from '../content';
import type { Concept } from '../content/types';
import type { Attempt, LessonEvent } from '../db/types';
import { type Band, endgameAccuracy, PROVISIONAL_N, unseenAccuracy, type UnseenAccuracy } from '../metrics/metrics';

/** Check for concepts assessed by exact endgame play-outs instead of puzzles. */
export const KPK_CHECK = {
  size: 5,
  pass: 4,
  rubric: 'check-kpk-v1: 5 unseen king-and-pawn starts (3 to win, 2 to hold) against perfect play; a start counts only if every move kept the theoretical result with no help; pass = 4 or more',
};

export const CHECK = {
  size: 5,
  pass: 4,
  /** The band everyone had at first, and still the hardest a learner whose level is not known yet is given. */
  band: { lo: 900, hi: 1300 } as Band,
  rubric: 'check-v1: 5 unseen puzzles on the concept, Lichess rating 900–1299, no hints; pass = 4 or more solved first try',
  /** How far under the practice level a check's band begins, the highest and the lowest it begins, and the answers a level needs to count. */
  under: 600,
  top: 1500,
  bottom: 400,
  minLevelN: 20,
  /** How far above its band a check may reach when the band does not hold enough unseen positions on the topic. */
  reach: 600,
};

/**
 * The rating band a check is drawn from. It was 900–1299 for everyone: the owner, at a
 * practice level near 1600, solved 35 of 38 check positions in about 20 seconds each, which
 * checked nothing (ADR-065). The band begins CHECK.under points under the practice level, in
 * steps of 100, and never over CHECK.top: about nine in ten solved, so 4 of 5 is a pass for
 * someone who has the idea and not a formality.
 *
 * Since ADR-067 it follows the level down as well, to the bottom of the pack (CHECK.bottom).
 * It used never to begin under 900: someone at 700 solved one check position in eleven and
 * could not pass a check at all, and the topics that wait on a passed check never opened.
 * Until the level rests on CHECK.minLevelN answers it is trusted to make a check easier (a
 * new person starts low) and not to make it harder than the band everyone had.
 */
export function checkBand(level: { level: number; n: number }): Band {
  const follow = Math.max(CHECK.bottom, Math.min(CHECK.top, Math.floor((level.level - CHECK.under) / 100) * 100));
  const lo = level.n < CHECK.minLevelN ? Math.min(CHECK.band.lo, follow) : follow;
  return { lo, hi: lo + (CHECK.band.hi - CHECK.band.lo) };
}

/**
 * The rating a check's positions are looked for around: the middle of its band, and lower
 * for someone whose level is inside the band (at the bottom of the pack the band cannot be
 * 600 under the level, so the easier half of it is asked first).
 */
export function checkTarget(band: Band, level: number): number {
  return Math.max(band.lo, Math.min((band.lo + band.hi) / 2, level - 200));
}

/** The rubric recorded with a check's result: the band it was drawn from is part of what was passed. */
export function checkRubric(band: Band): string {
  if (band.lo === CHECK.band.lo && band.hi === CHECK.band.hi) return CHECK.rubric;
  return `check-v3: 5 unseen puzzles on the concept, Lichess rating ${band.lo}–${band.hi - 1} (from ${CHECK.under} under the practice level, not under ${CHECK.bottom}; reaching higher where the topic has too few), no hints, none forced or a bare recapture; pass = 4 or more solved first try`;
}

/**
 * A passed check is asked again after this many days. One 4-of-5 result on the day (or the
 * day after) a lesson says little about what is still there weeks later.
 */
export const REFRESH_AFTER_DAYS = 21;
/** A first check needs a night in between, not just a new date: a lesson at 23:55 is not checked at 00:05. */
export const MIN_CHECK_DELAY_MS = 6 * 3_600_000;

export type Stage = 'new' | 'started' | 'taught' | 'demonstrated';

export interface ConceptStatus {
  concept: Concept;
  stage: Stage;
  taughtVia: 'local-lesson' | 'self-reported-link' | null;
  /** When the lesson was first finished (or reported finished). */
  taughtAt: number | null;
  demonstratedVia: 'check' | 'pretest' | null;
  lastCheck: { passed: boolean; ts: number; correct: number | null; total: number | null } | null;
  prereqsMet: boolean;
  unmetPrereqs: string[];
  assessable: boolean;
  /** Has a lesson that works with no connection. */
  offlineLesson: boolean;
  hasAnyLesson: boolean;
  evidence: UnseenAccuracy;
  evidenceState: 'untested' | 'provisional' | 'measured';
  /** When a lesson on it was last finished (or reported finished), and how many times one was. */
  lastTaughtAt: number | null;
  taughtCount: number;
  /**
   * Studied, its check not passed, and the lesson not gone through since (ADR-067): the lesson
   * comes back before the check does. The owner met a check on a lesson read ten days before
   * and failed eight days before: "i don't remember learning this".
   */
  again: boolean;
  /** While `again`: when the lesson was first opened after the test was not passed (null when it has not been). */
  againBegunAt: number | null;
}

export function evidenceFor(concept: Concept, attempts: Attempt[]): UnseenAccuracy {
  const themes = conceptThemes(concept);
  if (themes.length) return unseenAccuracy(attempts, { themes });
  if (conceptOpenings(concept).length) return unseenAccuracy(attempts, { conceptId: concept.id });
  if (concept.assessment.kind === 'kpk-playout') return { ...endgameAccuracy(attempts), excluded: { repeats: 0, skipped: 0, guided: 0 } };
  return unseenAccuracy([]);
}

export function conceptStatuses(concepts: Concept[], events: LessonEvent[], attempts: Attempt[]): ConceptStatus[] {
  const byConcept = new Map<string, LessonEvent[]>();
  for (const e of [...events].sort((a, b) => a.ts - b.ts)) {
    const list = byConcept.get(e.conceptId) ?? [];
    list.push(e);
    byConcept.set(e.conceptId, list);
  }
  const partial = new Map<string, ConceptStatus>();
  for (const concept of concepts) {
    const evs = byConcept.get(concept.id) ?? [];
    const local = evs.some((e) => e.type === 'local-completed');
    const linked = evs.some((e) => e.type === 'link-marked-done');
    const checks = evs.filter((e) => e.type === 'check-passed' || e.type === 'check-failed');
    const passed = checks.find((e) => e.type === 'check-passed');
    const last = checks[checks.length - 1];
    const taughtBefore = passed ? evs.some((e) => (e.type === 'local-completed' || e.type === 'link-marked-done') && e.ts <= passed.ts) : false;
    const evidence = evidenceFor(concept, attempts);
    const lastTaught = evs.filter((e) => e.type === 'local-completed' || e.type === 'link-marked-done').pop();
    const again = !passed && !!lastTaught && hasAssessment(concept) && !!last && last.type === 'check-failed' && last.ts > lastTaught.ts;
    const taughtEvents = evs.filter((e) => e.type === 'local-completed' || e.type === 'link-marked-done');
    const taughtEvent = taughtEvents[0];
    const lastTaughtAt = taughtEvents.length ? taughtEvents[taughtEvents.length - 1]!.ts : null;
    partial.set(concept.id, {
      concept,
      stage: passed ? 'demonstrated' : local || linked ? 'taught' : evs.length ? 'started' : 'new',
      taughtVia: local ? 'local-lesson' : linked ? 'self-reported-link' : null,
      taughtAt: taughtEvent?.ts ?? null,
      demonstratedVia: passed ? (taughtBefore ? 'check' : 'pretest') : null,
      lastCheck: last ? { passed: last.type === 'check-passed', ts: last.ts, correct: last.detail?.correct ?? null, total: last.detail?.total ?? null } : null,
      prereqsMet: true,
      unmetPrereqs: [],
      assessable: hasAssessment(concept),
      offlineLesson: concept.localLessons.length > 0,
      hasAnyLesson: concept.localLessons.length > 0 || concept.links.length > 0,
      evidence,
      evidenceState: evidence.n === 0 ? 'untested' : evidence.n < PROVISIONAL_N ? 'provisional' : 'measured',
      lastTaughtAt,
      taughtCount: taughtEvents.length,
      again,
      againBegunAt: again ? evs.find((e) => (e.type === 'local-started' || e.type === 'link-opened') && e.ts > last!.ts)?.ts ?? null : null,
    });
  }
  for (const s of partial.values()) {
    s.unmetPrereqs = s.concept.prereqs.filter((p) => {
      const ps = partial.get(p);
      if (!ps) return false;
      // A prerequisite with no assessment yet cannot be demonstrated; having studied it is enough.
      return ps.assessable ? ps.stage !== 'demonstrated' : ps.stage !== 'taught';
    });
    s.prereqsMet = s.unmetPrereqs.length === 0;
  }
  return concepts.map((c) => partial.get(c.id)!);
}

export function gradeCheck(attempts: Attempt[]): { complete: boolean; passed: boolean; correct: number; total: number } {
  const decided = attempts.filter((a) => a.outcome !== 'skipped');
  const correct = decided.filter((a) => a.outcome === 'success').length;
  const complete = decided.length >= CHECK.size;
  return { complete, passed: complete && correct >= CHECK.pass, correct, total: decided.length };
}

const sameLocalDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/**
 * The next concept for the protected new-learning block: the first in curriculum order that
 * is not yet taught, has its prerequisites met and has a lesson stored on the device.
 *
 * A concept that only has linked lessons is passed over, online or not, and reported as
 * `deferred` so the screen can say it is waiting: the learner studies mostly with no
 * connection, and a linked lesson that is never opened would otherwise hold up every
 * on-device lesson behind it. A linked concept is picked only when online and no on-device
 * lesson is ready.
 *
 * A concept whose check was not passed comes first, as `again`: its lesson once more, then
 * its check on a later day (ADR-067). Each failed check brings the lesson back once: a
 * returned lesson that was opened on an earlier day and left unfinished is not put in the way
 * of something new again (it stays "Lesson again" in Learn, and its check waits for it), or
 * someone who does not want to read it twice would never be taught anything new. Read again,
 * its check comes on a later day, and that day's lesson is a new one. A lesson on the device
 * goes before one that is only linked.
 *
 * A topic with an `audience` (the rules of the game) is picked only for that audience.
 */
export function nextToLearn(statuses: ConceptStatus[], opts: { online: boolean; newToChess?: boolean; now?: number }): { pick: ConceptStatus | null; deferred: ConceptStatus | null; again: boolean } {
  const now = opts.now ?? Date.now();
  // A topic written for people new to chess (the rules) is planned only for someone who said they are.
  const ready = statuses.filter((s) => s.stage !== 'taught' && s.stage !== 'demonstrated' && s.prereqsMet && s.hasAnyLesson && (!s.concept.audience || !!opts.newToChess));
  const onDevice = ready.find((s) => s.offlineLesson) ?? null;
  const linked = ready.find((s) => !s.offlineLesson) ?? null;
  const fresh = onDevice
    ? { pick: onDevice, deferred: linked && linked.concept.order < onDevice.concept.order ? linked : null }
    : linked && opts.online ? { pick: linked, deferred: null } : { pick: null, deferred: linked };
  const passedOver = (s: ConceptStatus) => s.againBegunAt !== null && !sameLocalDay(s.againBegunAt, now);
  const again = statuses
    .filter((s) => s.again && (s.offlineLesson || (s.hasAnyLesson && opts.online)) && !(fresh.pick && passedOver(s)))
    .sort((a, b) => Number(b.offlineLesson) - Number(a.offlineLesson) || a.lastCheck!.ts - b.lastCheck!.ts || a.concept.order - b.concept.order)[0] ?? null;
  if (again) return { pick: again, deferred: null, again: true };
  return { ...fresh, again: false };
}

/**
 * A demonstrated concept whose evidence has gone stale: the last check was passed more than
 * REFRESH_AFTER_DAYS ago, or a later re-check was not passed. It still unlocks what depends
 * on it (taking that away would lock lessons already begun); it is flagged and re-checked.
 */
export function needsRefresh(s: ConceptStatus, now: number): boolean {
  if (s.stage !== 'demonstrated' || !s.assessable || !s.lastCheck) return false;
  return !s.lastCheck.passed || now - s.lastCheck.ts >= REFRESH_AFTER_DAYS * 86_400_000;
}

/**
 * The check to give inside today's session, if any.
 *  - A first check is never given on the day the lesson was studied, and the concept that
 *    has waited longest goes first.
 *  - A check that was not passed is not given again until the lesson has been gone through
 *    again (`again`), and then not on that day either.
 *  - Otherwise a demonstrated concept that needs a refresh is re-checked.
 *  - No concept is checked twice on one day.
 */
export function checkForSession(statuses: ConceptStatus[], now: number): { concept: Concept; why: 'first' | 'refresh' } | null {
  const notToday = (s: ConceptStatus) => !s.lastCheck || !sameLocalDay(s.lastCheck.ts, now);
  const first = statuses
    .filter((s) => s.stage === 'taught' && s.assessable && !s.again && s.lastTaughtAt !== null && now - s.lastTaughtAt >= MIN_CHECK_DELAY_MS && !sameLocalDay(s.lastTaughtAt, now) && notToday(s))
    .sort((a, b) => a.taughtAt! - b.taughtAt! || a.concept.order - b.concept.order)[0];
  if (first) return { concept: first.concept, why: 'first' };
  const stale = statuses
    .filter((s) => needsRefresh(s, now) && notToday(s))
    .sort((a, b) => a.lastCheck!.ts - b.lastCheck!.ts || a.concept.order - b.concept.order)[0];
  return stale ? { concept: stale.concept, why: 'refresh' } : null;
}

/** Concepts that were taught but not yet shown on unseen positions, in curriculum order. */
export function awaitingCheck(statuses: ConceptStatus[]): ConceptStatus[] {
  return statuses.filter((s) => s.stage === 'taught' && s.assessable);
}
