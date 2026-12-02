/**
 * A rule learned by making the move (ADR-079). The rules library decides everything here:
 * which moves can be made at all (the board offers no others) and whether the move made is
 * one of those the task asks for. Nothing is scored and nothing is recorded as an attempt:
 * this is being shown the rules, not being tested on them.
 */
import { applyUci, fenOf, isLegalUci, legalDests, positionFromFen, sameMove } from '../chess/rules';
import type { HandStep } from '../content/types';

export type HandVerdict =
  /** The move the task asks for: the position after it. */
  | { kind: 'done'; fen: string }
  /** A move the rules allow, but not the one asked for. */
  | { kind: 'other' }
  | { kind: 'illegal' };

export function judgeHand(step: HandStep, uci: string): HandVerdict {
  const pos = positionFromFen(step.fen);
  if (!isLegalUci(pos, uci)) return { kind: 'illegal' };
  const asked = step.accept === 'any' || step.accept.some((a) => sameMove(pos, uci, a));
  return asked ? { kind: 'done', fen: fenOf(applyUci(pos, uci)) } : { kind: 'other' };
}

/** A move that does the task, for "Show me". */
export function handAnswer(step: HandStep): string {
  if (step.accept !== 'any') return step.accept[0]!;
  for (const [from, tos] of legalDests(positionFromFen(step.fen))) if (tos[0]) return `${from}${tos[0]}`;
  throw new Error(`No legal move in ${step.fen}`);
}
