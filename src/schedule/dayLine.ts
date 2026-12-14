/**
 * What today's training is, in a title, one sentence and a strip of its parts (ADR-069). The
 * home screen used to show the plan as four numbered rows with their minutes and reasons;
 * the owner did not read it ("the wall of text"). The plan is the same; this is how it is said.
 */
import { CONCEPT_BY_ID } from '../content';
import type { BlockKind, SessionRecord } from '../db/types';
import { isLessonAgain, isRulesFirst, testFirst } from './session';

export interface DayLine {
  title: string;
  line: string;
  /** The parts that will be done, in order, with their minutes (the strip under the sentence). */
  parts: { kind: BlockKind; label: string; minutes: number; done: boolean }[];
}

const LABEL: Record<BlockKind, string> = { review: 'Warm-up', learn: 'Lesson', apply: 'Practice', test: 'Test', play: 'Game', reflect: 'Notes' };

export function dayLine(session: SessionRecord): DayLine {
  const parts = session.blocks
    .filter((b) => b.status !== 'skipped' && b.budgetSec > 0)
    .map((b) => ({ kind: b.kind, label: b.carry ? 'Yesterday' : LABEL[b.kind], minutes: Math.max(1, Math.round(b.budgetSec / 60)), done: b.status === 'done' }));
  if (session.kind === 'play') return { title: 'A rapid game', line: 'One game, then a note on where it turned.', parts };
  const block = (k: BlockKind) => session.blocks.find((b) => b.kind === k && b.status !== 'skipped');
  const learn = block('learn');
  const apply = session.blocks.find((b) => b.kind === 'apply' && !b.carry);
  // Yesterday's practice, stopped partway, comes first (ADR-085), and the line says so.
  const carry = session.blocks.find((b) => b.carry && b.status !== 'skipped');
  const topic = (id: string | null | undefined) => (id ? CONCEPT_BY_ID.get(id)?.title ?? null : null);
  // A test that is due leads the day (planner v4) and is named, so the day's first thing is no surprise.
  const first = [
    carry?.positions ? `First yesterday’s last ${carry.positions}.` : '',
    testFirst(session) ? `${carry?.positions ? 'Then' : 'First'} the test on “${topic(block('test')?.conceptId) ?? 'an earlier topic'}”.` : '',
  ].filter(Boolean).join(' ');
  if (learn?.conceptId) {
    const title = topic(learn.conceptId) ?? 'A lesson';
    if (isRulesFirst(apply?.reason)) return { title, line: '', parts };
    if (isLessonAgain(learn.notice)) return { title, line: first ? `${first} Then this lesson again.` : 'Its test was missed: the lesson again.', parts };
    // Back from his games (ADR-083 §6a): the reason, with its numbers, so the lesson is not a surprise.
    if (learn.comeback === 'games' && learn.notice) return { title, line: first ? `${first} ${learn.notice}` : learn.notice, parts };
    return { title, line: first, parts };
  }
  return { title: topic(apply?.conceptId) ?? 'Practice', line: first, parts };
}
