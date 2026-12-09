/**
 * How hard the next named position of a topic is, right after its lesson (ADR-083). The
 * owner: "the puzzles are pretty hard considering we haven't really learned the concept yet".
 * The practice after a lesson was aimed at the overall level (ladder.ts), so someone at 1625
 * met forks at about 1425 straight after reading what a fork is, while 121 forks under 900 in
 * the pack were never reached.
 *
 * A topic has its own rung, read from that topic's named answers (nothing is stored):
 *   the first is well under the level and never over CAP: min(level − UNDER, CAP), and never
 *   under the easiest position the pack has on the topic;
 *   each solved first try climbs EARLY_UP for the first EARLY answers, then UP;
 *   each miss (or a hint) goes down DOWN;
 *   never above HI over the level.
 * Every answer on the topic counts, in any sitting, so a later sitting starts where the last
 * one rested. Named answers never move the level itself (metrics.ts) or the ladder.
 */
import { conceptThemes } from '../content';
import type { Concept } from '../content/types';
import { applyUci, fenOf, positionFromFen } from '../chess/rules';
import type { Attempt } from '../db/types';
import { isForkMove } from '../games/motifs';
import type { Aim } from './ladder';
import type { Puzzle } from './types';

export const TOPIC_LADDER = { version: 'topic-ladder-v1', UNDER: 600, CAP: 900, EARLY: 8, EARLY_UP: 150, UP: 50, DOWN: 100, HI: 150, WINDOW: 60, BELOW: 200 };

/** The test a topic's first move must pass, where the rules library can tell (the other topics join later). */
export const TOPIC_TEST: Record<string, (fen: string, uci: string) => boolean> = {
  'tactics.double-attack': isForkMove,
};

/** The position the solver faces (after the setup move) and the solver's first move. */
export function solverStart(p: Puzzle): { fen: string; first: string } {
  const [setup, first] = p.moves.split(' ');
  return { fen: fenOf(applyUci(positionFromFen(p.fen), setup!)), first: first! };
}

const pools = new WeakMap<Puzzle[], Map<string, Puzzle[]>>();

/** The pack's positions on the topic: its theme, and where the topic has a test, a first move that passes it. */
export function topicPuzzles(pool: Puzzle[], concept: Concept): Puzzle[] {
  let byConcept = pools.get(pool);
  if (!byConcept) pools.set(pool, (byConcept = new Map()));
  const hit = byConcept.get(concept.id);
  if (hit) return hit;
  const themes = conceptThemes(concept);
  const test = TOPIC_TEST[concept.id];
  const out = themes.length === 0 ? [] : pool.filter((p) => {
    if (!themes.some((t) => p.themes.includes(t))) return false;
    if (!test) return true;
    try {
      const s = solverStart(p);
      return test(s.fen, s.first);
    } catch {
      return false;
    }
  });
  byConcept.set(concept.id, out);
  return out;
}

/** The named answers on one topic, oldest first. */
export function namedAnswers(attempts: Attempt[], conceptId: string): Attempt[] {
  return attempts
    .filter((a) => a.named && a.exerciseKind === 'puzzle' && a.conceptId === conceptId && a.outcome !== 'skipped')
    .sort((x, y) => x.ts - y.ts);
}

/** The rating the next named position of a topic is aimed at. */
export function topicRung(level: number, bottom: number, answers: Attempt[]): number {
  const L = TOPIC_LADDER;
  let at = Math.max(bottom, Math.min(level - L.UNDER, L.CAP));
  const top = Math.max(at, level + L.HI);
  answers.forEach((a, i) => {
    at = a.outcome === 'success' ? Math.min(top, at + (i < L.EARLY ? L.EARLY_UP : L.UP)) : Math.max(bottom, at - L.DOWN);
  });
  return at;
}

export function topicAim(concept: Concept, level: number, pool: Puzzle[], attempts: Attempt[]): Aim {
  const own = topicPuzzles(pool, concept);
  const bottom = own.length ? Math.min(...own.map((p) => p.rating)) : 0;
  const target = topicRung(level, bottom, namedAnswers(attempts, concept.id));
  return { target, window: TOPIC_LADDER.WINDOW, floor: target - TOPIC_LADDER.BELOW };
}
