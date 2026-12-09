/**
 * The practice after a topic's lesson (ADR-083): the topic asked by its name, first from the
 * puzzle pack from easy (two thirds of the time), then the same pattern from his own games,
 * then his own moves as on any day. Nothing here counts toward the level or the topic's
 * evidence (Attempt.named).
 */
import type { Concept } from '../content/types';
import { type DrillPosition, drillPositions } from '../games/metrics';
import { chanceMotif, CONCEPT_MOTIF } from '../games/motifs';
import type { GameRecord } from '../games/types';

export const TOPIC_SHARE = 2 / 3;

export type TopicTurn = 'named' | 'games' | 'move';

/** What comes next in the practice part of a topic day; null when nothing is left to ask. */
export function topicTurn(o: { spentSec: number; budgetSec: number; puzzlesLeft: boolean; drillsLeft: boolean; movesLeft: boolean }): TopicTurn | null {
  if (o.spentSec < o.budgetSec * TOPIC_SHARE && o.puzzlesLeft) return 'named';
  if (o.drillsLeft) return 'games';
  if (o.movesLeft) return 'move';
  if (o.puzzlesLeft) return 'named';
  return null;
}

/** The positions from his games where he missed this topic's pattern, newest first. */
export function topicDrills(games: GameRecord[], concept: Concept): DrillPosition[] {
  const motif = CONCEPT_MOTIF[concept.id];
  if (!motif) return [];
  return drillPositions(games).filter((d) => chanceMotif(d.event) === motif);
}
