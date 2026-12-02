/**
 * What today's training is, in a title, one sentence and a strip of its parts (ADR-069). The
 * home screen used to show the plan as four numbered rows with their minutes and reasons;
 * the owner did not read it ("the wall of text"). The plan is the same; this is how it is said.
 */
import { CONCEPT_BY_ID } from '../content';
import type { BlockKind, SessionRecord } from '../db/types';
import { LESSON_AGAIN, RULES_FIRST } from './session';

export interface DayLine {
  title: string;
  line: string;
  /** The parts that will be done, in order, with their minutes (the strip under the sentence). */
  parts: { kind: BlockKind; label: string; minutes: number }[];
}

const LABEL: Record<BlockKind, string> = { review: 'Review', learn: 'Lesson', apply: 'Practice', test: 'Test', play: 'Game', reflect: 'Notes' };

export function dayLine(session: SessionRecord, ownGames: boolean): DayLine {
  const parts = session.blocks
    .filter((b) => b.status !== 'skipped' && b.budgetSec > 0)
    .map((b) => ({ kind: b.kind, label: LABEL[b.kind], minutes: Math.max(1, Math.round(b.budgetSec / 60)) }));
  if (session.kind === 'play') return { title: 'A rapid game', line: 'One game with full attention, then a note on where it turned.', parts };
  const block = (k: BlockKind) => session.blocks.find((b) => b.kind === k && b.status !== 'skipped');
  const learn = block('learn');
  const apply = session.blocks.find((b) => b.kind === 'apply');
  const topic = (id: string | null | undefined) => (id ? CONCEPT_BY_ID.get(id)?.title ?? null : null);
  const games = ownGames ? ', some from your own games' : '';
  if (learn?.conceptId) {
    const title = topic(learn.conceptId) ?? 'A lesson';
    if (apply?.reason === RULES_FIRST) return { title, line: 'The rules come first: a lesson to read. Positions start once the rules are read.', parts };
    if (learn.notice === LESSON_AGAIN) return { title, line: `You missed its test, so the lesson is back. Then positions to solve${games}.`, parts };
    return { title, line: `A lesson, then positions to solve${games}.`, parts };
  }
  return { title: topic(apply?.conceptId) ?? 'Practice', line: `Positions to solve${games}.`, parts };
}
