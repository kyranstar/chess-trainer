/**
 * What Learn says about a concept (ADR-064): one of five plain labels for the list, and a short
 * line for the concept's page. They are read off the curriculum's stages (ADR-029) and never
 * claim more than the evidence: a failed second test is "Test due", not "Learned".
 */
import { type ConceptStatus, needsRefresh } from './curriculum';

export type LearnLabel = 'Learned' | 'Test due' | 'Lesson again' | 'Studied' | 'Started' | 'Not started';

export function learnLabel(s: ConceptStatus, now: number = Date.now()): LearnLabel {
  if (needsRefresh(s, now)) return 'Test due';
  if (s.stage === 'demonstrated') return 'Learned';
  // A check that was not passed waits for the lesson to be gone through again (ADR-067).
  if (s.again) return 'Lesson again';
  if (s.stage === 'taught') return s.assessable ? 'Test due' : 'Studied';
  if (s.stage === 'started') return 'Started';
  return 'Not started';
}

export function statusLine(s: ConceptStatus, now: number = Date.now()): string {
  if (needsRefresh(s, now)) return s.lastCheck?.passed ? 'Learned · test due again' : 'Test due · the last one was not passed';
  if (s.stage === 'demonstrated') {
    if (s.demonstratedVia === 'pretest') return 'Learned by pre-test';
    const c = s.lastCheck;
    return c?.total ? `Learned · passed the test, ${c.correct} of ${c.total}` : 'Learned';
  }
  if (s.again) return `Test not passed${s.lastCheck?.total ? `, ${s.lastCheck.correct} of ${s.lastCheck.total}` : ''} · the lesson again, then the test`;
  if (s.stage === 'taught') {
    if (!s.assessable) return 'Studied';
    return s.taughtVia === 'self-reported-link' ? 'Marked done by you · test due' : 'Studied · test due';
  }
  return s.stage === 'started' ? 'Started' : 'Not started';
}

/** Concepts learned and not since failed on a re-check (a re-check merely due still counts). */
export function learnedCount(statuses: ConceptStatus[], now: number = Date.now()): number {
  return statuses.filter((s) => s.stage === 'demonstrated' && !(needsRefresh(s, now) && s.lastCheck && !s.lastCheck.passed)).length;
}
