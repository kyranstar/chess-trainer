/**
 * The order of the practice part after a lesson (ADR-084): the lesson's own positions first,
 * then turns from his games and the lesson's positions by turns. Until then the first turn was
 * from his games, so the practice seemed to have nothing to do with the lesson just studied
 * (owner's flag of 12 December: "seems unrelated from the lesson? it should start with the
 * lesson first no?").
 */

/** How many of the lesson's positions open the practice before his games come in. */
export const LESSON_LEAD = 3;

export type PracticeTurn = {
  /** True for a turn from his own games, false for one of the lesson's positions. */
  own: boolean;
  /** How many turns from his games came before this one: their order (move, missed move, move, sense) follows it. */
  ownBefore: number;
};

/**
 * The turn at `index` of the practice part. With no lesson every turn is from his games. Once
 * the lesson's positions have run out (`lessonOutAt`, the turn where that was found) every later
 * turn is from his games: the part goes on instead of ending.
 */
export function practiceTurn(index: number, lesson: boolean, lessonOutAt: number | null = null): PracticeTurn {
  const own = (i: number) => !lesson || (lessonOutAt !== null && i >= lessonOutAt) || (i >= LESSON_LEAD && (i - LESSON_LEAD) % 2 === 0);
  let ownBefore = 0;
  for (let i = 0; i < index; i++) if (own(i)) ownBefore++;
  return { own: own(index), ownBefore };
}
