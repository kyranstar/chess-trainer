/**
 * "Share" on a solved position (ADR-099): the text that passes a solved "Find the move" position to someone
 * else. One mark per move the solver had to find (right first time, right after a miss, or
 * shown), so the result travels without the answer, then the link to the same position.
 */
import { type Mark, SQUARE } from './day';

export function findText(marks: Mark[], link: string): string {
  return ['Chess Trainer · Find the move', marks.map((m) => SQUARE[m]).join(''), link].join('\n');
}
